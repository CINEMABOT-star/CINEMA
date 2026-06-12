# CINEMA

Watch party privata e statica per guardare contenuti legali in contemporanea.

## Come funziona

- Apri `index.html` o pubblicalo con GitHub Pages.
- Copia il link della stanza e mandalo all'altra persona.
- Il primo browser che apre la stanza diventa presentatore.
- Chi entra dopo riceve automaticamente video, play/pausa e posizione corrente.
- In alternativa premi `Condividi scheda/schermo` e scegli la scheda o finestra del film.

## Contenuti supportati

- Link YouTube.
- Link diretti a file video compatibili con il browser, per esempio `.mp4`, se il server consente la riproduzione da browser.
- Condivisione schermo del browser tramite WebRTC.

Per continuare a lavorare mentre l'altra persona guarda, scegli la scheda o la finestra dove gira il film. Evita di condividere lo schermo intero se non vuoi mostrare altre app o notifiche.

Non integra servizi pirata o contenuti non autorizzati.

## Pubblicazione su GitHub Pages

Da un terminale con Git installato:

```powershell
cd C:\Users\iamdr\Desktop\CINEMA
git init
git add .
git commit -m "Create CINEMA watch party"
git branch -M main
git remote add origin https://github.com/CINEMABOT-star/CINEMA.git
git push -u origin main
```

Poi su GitHub:

1. Crea il repository `CINEMA` se non esiste.
2. Apri `Settings` -> `Pages`.
3. In `Build and deployment`, scegli `Deploy from a branch`.
4. Seleziona branch `main` e cartella `/root`.

Il sito sara disponibile a un indirizzo simile:

```text
https://cinemabot-star.github.io/CINEMA/
```
