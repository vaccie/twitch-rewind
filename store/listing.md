# Chrome Web Store listing

Everything to paste into the Developer Dashboard. Images are in `store/images/`
(re-render them with `store/render.sh` after editing `store/src/shots.html`).

## Package

- File: `releases/rewind-for-twitch-<version>.zip` (the contents of `extension/`, manifest at the root).

## Store listing tab

**Name / summary**: come from the manifest (`_locales/*/messages.json`).

**Category**: Entertainment
**Language**: English (plus an Italian listing, from `_locales/it`)

**Description (English)**

```
Rewind any Twitch live stream, then jump back to live with one click.

Rewind for Twitch adds a seek bar to Twitch live streams. Click anywhere on it to watch that moment again, then press "Back to live" to return to the stream instantly.

FEATURES
• Seek bar on every live stream: hover the player, click a moment, and it plays from there.
• Back to live in one click (or press L). Twitch's own player keeps running underneath, muted, so going back is instant and doesn't trigger a new pre-roll.
• Synced chat: while you rewind, the chat from that moment scrolls along with the video. Prefer the live chat? Switch with one click.
• Works on channels that don't save VODs: the extension records the stream in your browser while you watch (local rewind), so you can still go back over what you have seen. Each channel keeps its own recording, even after a reload.
• Speed up to 2x to catch up, quality up to Source, fullscreen, volume.
• Keyboard shortcuts: ← / → 10 seconds, Space or K play/pause, M mute, L back to live.
• English and Italian interface.

PRIVACY
• No browser permissions requested.
• It only talks to Twitch's own servers. No analytics, no tracking, no servers of its own.
• Local recordings stay on your computer and are deleted automatically.

GOOD TO KNOW
• If Twitch has not listed the VOD of the stream yet, the extension looks for its recording on Twitch's servers, only on channels whose VODs you can watch. The chat then goes back to when you opened the page.
• On channels without VODs the rewind only goes back to when you opened the page.
• Subscriber-only VODs can be rewound only if you are subscribed and signed in. The extension does not get around any restriction.
• Local rewind downloads the stream a second time and uses disk space (about 11 MB per minute at 480p).

Open source (MIT): https://github.com/vaccie/twitch-rewind

Rewind for Twitch is an independent project, not affiliated with or endorsed by Twitch Interactive, Inc.
```

**Description (Italian)**

```
Riavvolgi qualsiasi live di Twitch e torna in diretta con un clic.

Rewind for Twitch aggiunge una barra di avanzamento alle dirette di Twitch. Clicca su un punto qualsiasi per rivedere quel momento, poi premi "Torna live" per tornare subito in diretta.

FUNZIONI
• Barra di rewind su ogni live: passa il mouse sul player, clicca su un momento e riparte da lì.
• Torna in diretta con un clic (o con il tasto L). Il player di Twitch resta in live sotto, in muto: si torna in diretta all'istante, senza nuove pubblicità.
• Chat sincronizzata: mentre riavvolgi, la chat di quel momento scorre insieme al video. Preferisci la chat live? Basta un clic.
• Funziona anche sui canali che non salvano i VOD: l'estensione registra la live nel tuo browser mentre guardi (rewind locale), così puoi comunque tornare indietro su quello che hai visto. Ogni canale ha la sua registrazione, anche dopo un ricaricamento.
• Velocità fino a 2x per recuperare, qualità fino a Sorgente, schermo intero, volume.
• Scorciatoie: ← / → 10 secondi, Spazio o K play/pausa, M muto, L torna live.
• Interfaccia in italiano e in inglese.

PRIVACY
• Nessun permesso del browser richiesto.
• Parla solo con i server di Twitch. Nessuna analitica, nessun tracciamento, nessun server proprio.
• Le registrazioni locali restano sul tuo computer e vengono eliminate in automatico.

DA SAPERE
• Se Twitch non ha ancora messo in elenco il VOD della live, l'estensione ne cerca la registrazione sui server di Twitch, solo sui canali di cui puoi vedere i VOD. In quel caso la chat parte da quando hai aperto la pagina.
• Sui canali senza VOD il rewind arriva solo fino a quando hai aperto la pagina.
• I VOD riservati agli abbonati si possono riavvolgere solo se sei abbonato e hai fatto l'accesso. L'estensione non aggira nessuna restrizione.
• Il rewind locale scarica la live una seconda volta e occupa spazio su disco (circa 11 MB al minuto a 480p).

Open source (MIT): https://github.com/vaccie/twitch-rewind

Rewind for Twitch è un progetto indipendente, non affiliato né approvato da Twitch Interactive, Inc.
```

**Graphic assets** (per language: `-en` / `-it`)

- Store icon 128×128: `store-icon-128.png`
- Screenshots 1280×800: `screenshot-1` … `screenshot-5`
- Small promo tile 440×280: `promo-small`
- Marquee promo tile 1400×560: `promo-marquee`

**Additional fields**

- Official URL: none
- Homepage URL: https://github.com/vaccie/twitch-rewind
- Support URL: https://github.com/vaccie/twitch-rewind/issues
- Mature content: No

## Privacy tab

**Single purpose**

```
Adds a rewind seek bar to Twitch live streams, so the user can watch an earlier moment of the stream they are watching (with its chat) and jump back to live.
```

**Host permission justification** (content script on `https://www.twitch.tv/*`)

```
The extension only runs on twitch.tv channel pages, where it draws the rewind seek bar over the Twitch player, plays the earlier part of the stream, and shows the chat from that moment. It needs no other site and requests no browser permissions.
```

**Remote code**: No, I am not using remote code. (hls.js is bundled in the package, unmodified.)

**Data usage**

- Check: **Authentication information**. If the user is signed in to Twitch, the extension reads the
  Twitch `auth-token` cookie and sends it only to Twitch's own API, to request VOD and live playback tokens
  (needed to rewind subscriber-only VODs). It is not stored or sent anywhere else.
- Everything else: unchecked.
- Certify all three: not sold to third parties; not used for purposes unrelated to the single purpose;
  not used to determine creditworthiness or for lending.

**Privacy policy URL**: https://github.com/vaccie/twitch-rewind/blob/main/PRIVACY.md

## Distribution tab

- Payment: free
- Visibility: Public
- Regions: all regions
