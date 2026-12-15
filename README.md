# Twitch Rewind

Estensione per Chrome che aggiunge la barra per tornare indietro nelle live di Twitch, tipo quella dei VOD.

Twitch ha già lo Stream Rewind, ma va solo sui canali dove lo streamer l'ha attivato. Questa funziona su qualsiasi live, basta che il canale salvi i VOD.

![anteprima](docs/preview.svg)

## Cosa fa

- passi il mouse sul player e compare la barra, clicchi dove vuoi e torni a quel punto
- tasto TORNA LIVE per rientrare in diretta
- mentre sei indietro puoi scegliere se vedere la chat live o quella del VOD (sincronizzata col punto in cui sei)
- ±10s, velocità fino a 2x per recuperare, qualità, schermo intero

Tasti: frecce ←/→ per ±10s, spazio per pausa, M muto, L torna live.

## Installazione

1. Scarica lo zip dalle [release](../../releases) ed estrailo (oppure clona il repo)
2. Vai su `chrome://extensions` e attiva la modalità sviluppatore
3. "Carica estensione non pacchettizzata" e scegli la cartella `extension`
4. Ricarica Twitch

Va anche su Edge, Brave, Opera ecc.

## Come funziona

Quando una live ha i VOD attivi, Twitch la registra mentre è ancora in corso e il VOD si può già guardare. L'estensione prende quel VOD e lo fa partire con [hls.js](https://github.com/video-dev/hls.js) sopra il player di Twitch. La live resta sotto mutata, quindi quando premi TORNA LIVE togli solo il player sopra.

Il player di Twitch non viene toccato, quindi non dà problemi con adblocker, 7TV, FFZ e simili.

## Limiti

- se lo streamer non salva i VOD non funziona
- VOD solo per abbonati: funziona solo se sei abbonato
- l'ultimo minuto circa non è ancora nel VOD, cliccando lì torni in live
- le miniature sulla barra durante la live di solito non ci sono ancora, vedi solo l'orario
- se Twitch cambia qualcosa può rompersi, apri una issue

## Licenza

MIT. hls.js è Apache-2.0 (vedi [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

Non affiliato con Twitch.
