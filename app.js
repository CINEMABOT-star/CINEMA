const qs = new URLSearchParams(window.location.search);
const roomId = qs.get("room") || makeRoomId();
const hostPeerId = `cinema-${roomId}-host`;
const clientPeerId = `cinema-${roomId}-${Math.random().toString(36).slice(2, 9)}`;

const els = {
  status: document.querySelector("#connectionStatus"),
  roleText: document.querySelector("#roleText"),
  shareLink: document.querySelector("#shareLink"),
  copyLinkBtn: document.querySelector("#copyLinkBtn"),
  mediaForm: document.querySelector("#mediaForm"),
  mediaUrl: document.querySelector("#mediaUrl"),
  screen: document.querySelector("#screenPlayer"),
  youtube: document.querySelector("#youtubePlayer"),
  video: document.querySelector("#videoPlayer"),
  empty: document.querySelector("#emptyState"),
  startScreenBtn: document.querySelector("#startScreenBtn"),
  stopScreenBtn: document.querySelector("#stopScreenBtn"),
  playBtn: document.querySelector("#playBtn"),
  pauseBtn: document.querySelector("#pauseBtn"),
  syncBtn: document.querySelector("#syncBtn"),
  seek: document.querySelector("#seekRange"),
  currentTime: document.querySelector("#currentTime"),
  duration: document.querySelector("#duration"),
  peerList: document.querySelector("#peerList"),
};

let peer;
let hostConn;
let isHost = false;
let youtubePlayer;
let youtubeReady = false;
let media = null;
let screenStream = null;
let suppressBroadcast = false;
const clients = new Map();
const screenCalls = new Map();

init();

function init() {
  loadYouTubeApi();

  if (!qs.get("room")) {
    const url = new URL(window.location.href);
    url.searchParams.set("room", roomId);
    window.history.replaceState(null, "", url);
  }

  els.shareLink.value = window.location.href;
  els.copyLinkBtn.addEventListener("click", copyShareLink);
  els.mediaForm.addEventListener("submit", loadFromForm);
  els.startScreenBtn.addEventListener("click", startScreenShare);
  els.stopScreenBtn.addEventListener("click", stopScreenShare);
  els.playBtn.addEventListener("click", () => control("play"));
  els.pauseBtn.addEventListener("click", () => control("pause"));
  els.syncBtn.addEventListener("click", requestSync);
  els.seek.addEventListener("input", seekFromSlider);
  els.video.addEventListener("play", () => broadcastState("play"));
  els.video.addEventListener("pause", () => broadcastState("pause"));
  els.video.addEventListener("seeked", () => broadcastState("seek"));
  els.video.addEventListener("timeupdate", updateClock);
  els.video.addEventListener("loadedmetadata", updateClock);

  becomeHostOrClient();
  setInterval(() => {
    updateClock();
    if (isHost && media) broadcast({ type: "heartbeat", state: getState() });
  }, 2000);
}

function loadYouTubeApi() {
  const script = document.createElement("script");
  script.src = "https://www.youtube.com/iframe_api";
  document.head.append(script);
}

window.onYouTubeIframeAPIReady = () => {
  youtubePlayer = new YT.Player("youtubePlayer", {
    height: "100%",
    width: "100%",
    playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onReady: () => {
        youtubeReady = true;
      },
      onStateChange: (event) => {
        if (!media || media.kind !== "youtube" || suppressBroadcast) return;
        if (event.data === YT.PlayerState.PLAYING) broadcastState("play");
        if (event.data === YT.PlayerState.PAUSED) broadcastState("pause");
      },
    },
  });
};

function becomeHostOrClient() {
  setStatus("Connessione alla stanza...");
  peer = new Peer(hostPeerId);

  peer.on("open", () => {
    isHost = true;
    setStatus("Sei il presentatore");
    els.roleText.textContent = "Chi entra con questo link vedra il film e la posizione del presentatore.";
    attachHostHandlers(peer);
    attachCallHandler(peer);
    updatePeers();
  });

  peer.on("error", () => {
    if (isHost) return;
    peer.destroy();
    joinHost();
  });
}

function joinHost() {
  peer = new Peer(clientPeerId);
  peer.on("open", () => {
    hostConn = peer.connect(hostPeerId, { reliable: true });
    attachCallHandler(peer);
    hostConn.on("open", () => {
      setStatus("Connesso alla stanza");
      els.roleText.textContent = "Stai seguendo il presentatore. Puoi chiedere una risincronizzazione se serve.";
      hostConn.send({ type: "hello" });
      hostConn.send({ type: "syncRequest" });
    });
    hostConn.on("data", handleMessage);
    hostConn.on("close", () => setStatus("Presentatore disconnesso"));
  });
}

function attachHostHandlers(host) {
  host.on("connection", (conn) => {
    clients.set(conn.peer, conn);
    updatePeers();
    conn.on("data", (msg) => {
      if (msg.type === "syncRequest" && media) {
        conn.send({ type: "state", state: getState() });
      }
    });
    conn.on("close", () => {
      clients.delete(conn.peer);
      updatePeers();
    });
    conn.on("open", () => {
      if (media) conn.send({ type: "state", state: getState() });
      if (screenStream) callPeerWithScreen(conn.peer);
    });
  });
}

function attachCallHandler(activePeer) {
  activePeer.on("call", (call) => {
    call.answer();
    call.on("stream", (stream) => showScreenStream(stream, false));
    call.on("close", clearRemoteScreen);
    call.on("error", clearRemoteScreen);
  });
}

async function startScreenShare() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    setStatus("Condivisione schermo non supportata");
    return;
  }

  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true,
    });
  } catch {
    setStatus("Condivisione annullata");
    return;
  }

  screenStream.getVideoTracks()[0]?.addEventListener("ended", stopScreenShare);
  showScreenStream(screenStream, true);
  els.startScreenBtn.disabled = true;
  els.stopScreenBtn.disabled = false;
  setStatus("Schermo in condivisione");

  if (isHost) {
    clients.forEach((conn) => callPeerWithScreen(conn.peer));
  } else if (hostConn?.open) {
    callPeerWithScreen(hostPeerId);
  }
}

function callPeerWithScreen(peerId) {
  if (!screenStream || !peer || screenCalls.has(peerId)) return;
  const call = peer.call(peerId, screenStream);
  if (!call) return;
  screenCalls.set(peerId, call);
  call.on("close", () => screenCalls.delete(peerId));
  call.on("error", () => screenCalls.delete(peerId));
}

function stopScreenShare() {
  if (screenStream) {
    screenStream.getTracks().forEach((track) => track.stop());
  }
  screenStream = null;
  screenCalls.forEach((call) => call.close());
  screenCalls.clear();
  els.startScreenBtn.disabled = false;
  els.stopScreenBtn.disabled = true;
  els.screen.srcObject = null;
  els.screen.hidden = true;
  els.empty.hidden = Boolean(media);
  if (isHost) broadcast({ type: "screenStopped" });
  else if (hostConn?.open) hostConn.send({ type: "screenStopped" });
  setStatus("Condivisione fermata");
}

function showScreenStream(stream, muted) {
  media = null;
  els.screen.srcObject = stream;
  els.screen.muted = muted;
  els.screen.hidden = false;
  els.youtube.hidden = true;
  els.video.hidden = true;
  els.empty.hidden = true;
  els.screen.play().catch(() => setStatus("Premi play sul video condiviso"));
}

function clearRemoteScreen() {
  if (screenStream) return;
  els.screen.srcObject = null;
  els.screen.hidden = true;
  els.empty.hidden = Boolean(media);
}

function loadFromForm(event) {
  event.preventDefault();
  const url = els.mediaUrl.value.trim();
  if (!url) return;
  const parsed = parseMedia(url);
  if (!parsed) {
    setStatus("Link video non supportato");
    return;
  }
  loadMedia(parsed, { time: 0, paused: true });
  broadcast({ type: "state", state: getState() });
}

function parseMedia(url) {
  const youtubeId = extractYouTubeId(url);
  if (youtubeId) return { kind: "youtube", url, id: youtubeId };
  return { kind: "video", url };
}

function extractYouTubeId(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.hostname.includes("youtu.be")) return url.pathname.slice(1);
    if (url.hostname.includes("youtube.com")) return url.searchParams.get("v");
  } catch {
    return null;
  }
  return null;
}

function loadMedia(nextMedia, state) {
  media = nextMedia;
  clearLocalScreenPreview();
  els.empty.hidden = true;
  els.mediaUrl.value = nextMedia.url || "";

  if (nextMedia.kind === "youtube") {
    els.video.hidden = true;
    els.youtube.hidden = false;
    waitForYouTube(() => {
      youtubePlayer.loadVideoById(nextMedia.id, state.time || 0);
      if (state.paused) youtubePlayer.pauseVideo();
    });
    return;
  }

  els.youtube.hidden = true;
  els.video.hidden = false;
  if (els.video.src !== nextMedia.url) els.video.src = nextMedia.url;
  els.video.currentTime = state.time || 0;
  if (state.paused) els.video.pause();
  else els.video.play().catch(() => setStatus("Premi play per avviare il video"));
}

function clearLocalScreenPreview() {
  if (!screenStream) {
    els.screen.srcObject = null;
    els.screen.hidden = true;
  }
}

function waitForYouTube(callback) {
  if (youtubeReady && youtubePlayer) callback();
  else setTimeout(() => waitForYouTube(callback), 150);
}

function control(action) {
  if (!media) return;
  if (action === "play") {
    if (media.kind === "youtube") youtubePlayer.playVideo();
    else els.video.play();
  }
  if (action === "pause") {
    if (media.kind === "youtube") youtubePlayer.pauseVideo();
    else els.video.pause();
  }
  broadcastState(action);
}

function seekFromSlider() {
  if (!media) return;
  const duration = getDuration();
  const time = duration * (Number(els.seek.value) / 1000);
  if (media.kind === "youtube") youtubePlayer.seekTo(time, true);
  else els.video.currentTime = time;
  broadcastState("seek");
}

function requestSync() {
  if (isHost) {
    broadcast({ type: "state", state: getState() });
  } else if (hostConn?.open) {
    hostConn.send({ type: "syncRequest" });
  }
}

function broadcastState(reason) {
  if (suppressBroadcast || !isHost || !media) return;
  broadcast({ type: "state", reason, state: getState() });
}

function getState() {
  return {
    media,
    time: getCurrentTime(),
    duration: getDuration(),
    paused: isPaused(),
    at: Date.now(),
  };
}

function handleMessage(message) {
  if ((message.type === "state" || message.type === "heartbeat") && message.state) {
    applyState(message.state, message.type === "heartbeat");
  }
  if (message.type === "screenStopped") {
    clearRemoteScreen();
  }
}

function applyState(state, gentle) {
  if (!state.media) return;
  suppressBroadcast = true;
  loadMedia(state.media, state);

  const latency = state.paused ? 0 : (Date.now() - state.at) / 1000;
  const targetTime = (state.time || 0) + latency;

  setTimeout(() => {
    const drift = Math.abs(getCurrentTime() - targetTime);
    if (!gentle || drift > 1.5) {
      if (state.media.kind === "youtube") youtubePlayer.seekTo(targetTime, true);
      else els.video.currentTime = targetTime;
    }
    if (!state.paused) control("play");
    else control("pause");
    suppressBroadcast = false;
  }, 250);
}

function broadcast(payload) {
  clients.forEach((conn) => {
    if (conn.open) conn.send(payload);
  });
}

function getCurrentTime() {
  if (!media) return 0;
  if (media.kind === "youtube" && youtubePlayer?.getCurrentTime) return youtubePlayer.getCurrentTime() || 0;
  return els.video.currentTime || 0;
}

function getDuration() {
  if (!media) return 0;
  if (media.kind === "youtube" && youtubePlayer?.getDuration) return youtubePlayer.getDuration() || 0;
  return els.video.duration || 0;
}

function isPaused() {
  if (!media) return true;
  if (media.kind === "youtube" && youtubePlayer?.getPlayerState) {
    return youtubePlayer.getPlayerState() !== YT.PlayerState.PLAYING;
  }
  return els.video.paused;
}

function updateClock() {
  const duration = getDuration();
  const current = getCurrentTime();
  els.currentTime.textContent = formatTime(current);
  els.duration.textContent = formatTime(duration);
  els.seek.value = duration ? String(Math.round((current / duration) * 1000)) : "0";
}

function updatePeers() {
  els.peerList.innerHTML = "";
  const people = isHost ? ["Tu (presentatore)", ...clients.keys()] : ["Tu", "Presentatore"];
  people.forEach((name) => {
    const li = document.createElement("li");
    li.textContent = name;
    els.peerList.append(li);
  });
}

function copyShareLink() {
  navigator.clipboard.writeText(els.shareLink.value).then(
    () => setStatus("Link copiato"),
    () => setStatus("Copia manualmente il link")
  );
}

function setStatus(text) {
  els.status.textContent = text;
}

function makeRoomId() {
  return Math.random().toString(36).slice(2, 8);
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
