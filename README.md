<p align="center">
  <img src="extension/icons/icon-128.png" width="96" alt="Twitch Rewind">
</p>

<h1 align="center">Twitch Rewind</h1>

<p align="center">
  <b>Torna indietro in qualsiasi live di Twitch, poi rientra in diretta con un clic.</b><br>
  Barra di scorrimento sulle live · chat del VOD sincronizzata · tasto <code>● TORNA LIVE</code>
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-9147ff">
  <img alt="Versione" src="https://img.shields.io/badge/versione-0.1.0-9147ff">
  <img alt="Licenza MIT" src="https://img.shields.io/badge/licenza-MIT-green">
</p>

<p align="center">
  <img src="docs/preview.svg" width="820" alt="Anteprima dei controlli di Twitch Rewind">
</p>

---

Twitch ha lo **Stream Rewind** ufficiale, ma funziona solo sui canali in cui lo streamer l'ha attivato.
**Twitch Rewind** aggiunge la stessa esperienza a **tutte le live che salvano i VOD**: ti sei perso un momento? Trascina la barra, rivedilo, e torna in diretta quando vuoi.

## ✨ Funzioni

| | |
|---|---|
| ⏪ **Barra di scorrimento sulle live** | Passa il mouse sul player: compare una barra come quella dei VOD, con l'orario sotto il cursore. Clicca o trascina per tornare indietro. |
| 🔴 **Torna live** | Un clic (o il tasto `L`) e sei di nuovo in diretta, con l'audio come lo avevi lasciato. |
| 💬 **Chat del VOD o chat live** | Mentre riavvolgi scegli tu: la chat **di quel momento**, sincronizzata con il video (con badge, colori ed emote), oppure la chat **live** per continuare a scrivere. |
| 🎚️ **Controlli completi** | Play/pausa, ±10 s, volume, velocità (1x–2x per recuperare), qualità fino a Sorgente 1080p60, schermo intero. |
| ⌨️ **Scorciatoie** | `←` / `→` ±10 s · `Spazio`/`K` play/pausa · `M` muto · `L` torna live. Sulla live, `←` (con il mouse sul player) entra subito nel rewind. |
| 🧩 **Non tocca il player di Twitch** | Nessun hook sul worker del player: convive con TwitchAdblocker, 7TV, FFZ e BTTV. |
| 🔒 **Zero permessi** | Nessun permesso Chrome, nessun server esterno, nessun tracciamento. Tutto il codice è nel pacchetto. |

## 📦 Installazione

1. Scarica l'ultima versione dalla pagina [**Releases**](../../releases) (`twitch-rewind-x.y.z.zip`) ed estraila,
   oppure clona il repo: `git clone https://github.com/vaccie/twitch-rewind.git`
2. Apri `chrome://extensions` (funziona anche su Edge, Brave, Opera e Chromium in generale).
3. Attiva **Modalità sviluppatore** in alto a destra.
4. Clicca **Carica estensione non pacchettizzata** e scegli la cartella **`extension`**.
5. Apri una live su `twitch.tv` (o ricarica la pagina) e passa il mouse sul player.

## 🕹️ Come si usa

1. Sulla live, muovi il mouse sul player: sopra i controlli di Twitch appare la barra viola.
2. Clicca in un punto qualsiasi della barra. Si apre il player di rewind, con in alto quanto sei indietro rispetto alla diretta (es. `−14:12`).
3. Con **💬 Chat: VOD / Live** scegli quale chat vedere. La scelta viene ricordata.
4. Premi **● TORNA LIVE** per tornare in diretta.

La parte tratteggiata alla fine della barra è il tratto che Twitch non ha ancora salvato nel VOD (di solito meno di un minuto): cliccandoci torni semplicemente in diretta.

## ⚙️ Come funziona

Quando un canale ha i VOD attivi, Twitch registra la diretta **mentre è in corso**: il VOD esiste già con stato `RECORDING` e la sua playlist HLS (`EVENT`) cresce in tempo reale.

```
twitch.tv/<canale>
   │
   ├─ GQL  user.stream.archiveVideo ──► id del VOD in registrazione + orario d'inizio
   ├─ GQL  videoPlaybackAccessToken  ──► token di riproduzione del VOD
   └─ usher.ttvnw.net/vod/<id>.m3u8  ──► playlist (160p … Sorgente)
                                           │
                       hls.js ◄────────────┘   player di rewind sopra quello di Twitch
                                                (la live resta sotto, mutata)
```

- La **chat del VOD** viene letta a blocchi in base al minuto del video (`video.comments(contentOffsetSeconds)`) e mostrata sopra la colonna della chat, sincronizzata con il player.
- Il player originale di Twitch non viene mai modificato: per questo **Torna live** è istantaneo e non ci sono conflitti con adblocker o altre estensioni.

## ❓ Limiti

- **Serve che lo streamer salvi i VOD.** Se i VOD sono disattivati, la barra lo segnala e il rewind non è disponibile.
- **VOD riservati agli abbonati.** Se sei abbonato e hai fatto l'accesso, il rewind funziona. Altrimenti no: l'estensione **non aggira** le restrizioni decise dallo streamer.
- Le **anteprime** al passaggio del mouse compaiono solo quando Twitch ha già generato le miniature del VOD: durante la diretta di solito non ci sono e si vede solo l'orario.
- Twitch può cambiare API e layout in qualsiasi momento. Se qualcosa si rompe, apri una [issue](../../issues).

## 🛠️ Struttura

```
extension/
├── manifest.json      Manifest V3, nessun permesso
├── content.js         barra, player di rewind, chat del VOD
├── content.css        stile (palette Twitch)
├── icons/
└── vendor/hls.min.js  hls.js 1.5.20 (Apache-2.0)
```

Per sviluppare: modifica i file in `extension/`, poi premi ↻ sulla card dell'estensione in `chrome://extensions` e ricarica Twitch.

## 🤝 Progetti correlati

- [**Twitch Adblocker**](https://github.com/vaccie/twitch-adblocker): blocca le pubblicità nelle live. Le due estensioni funzionano insieme.

## 📄 Licenza

[MIT](LICENSE) © vaccie. Include [hls.js](https://github.com/video-dev/hls.js) (Apache-2.0), vedi [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Progetto indipendente, non affiliato né approvato da Twitch Interactive, Inc. "Twitch" è un marchio dei rispettivi proprietari.
