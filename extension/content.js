/* Twitch Rewind — seek bar on live streams, backed by the in-progress archive VOD. */
(() => {
  'use strict';

  const CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
  const LIVE_MARGIN = 40;          // s: a seek closer than this to the live point = back to live
  const INFO_REFRESH_MS = 60000;
  const MAX_CHAT_LINES = 150;
  const RESERVED = new Set([
    'directory', 'videos', 'settings', 'subscriptions', 'inventory', 'wallet', 'drops', 'search',
    'following', 'downloads', 'turbo', 'p', 'jobs', 'store', 'moderator', 'popout', 'friends',
    'messages', 'prime', 'bits', 'login', 'signup', 'logout', 'u', 'team', 'collections', 'clips',
    'payments', 'broadcast', 'dashboard', 'products', 'redeem', 'annual-recap', 'creatorcamp',
  ]);

  // ---------- helpers ----------
  const $el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const fmt = (s) => {
    s = Math.max(0, Math.floor(s || 0));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  };
  const fmtShort = (s) => {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
  };
  const store = {
    get(k, d) { try { const v = localStorage.getItem('trw-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('trw-' + k, JSON.stringify(v)); } catch {} },
  };
  const q = JSON.stringify; // safe GraphQL string literal

  // UI strings: Italian when the browser is in Italian, English otherwise
  const IT = (navigator.language || '').toLowerCase().startsWith('it');
  const T = IT ? {
    vodChat: 'Chat del VOD', liveChatBtn: 'Chat live ↗', liveChatTitle: 'Mostra la chat live',
    chatFoot: 'Stai rivedendo la chat di quel momento. Per scrivere torna alla chat live.',
    deletedUser: '(utente eliminato)', noVods: 'Rewind non disponibile: Twitch non offre il VOD di questa live',
    subOnly: 'Rewind non disponibile: VOD riservato agli abbonati', loading: 'Caricamento rewind…',
    behind: 'dalla diretta', play: 'Play/Pausa (spazio)', back: 'Indietro 10s (←)', fwd: 'Avanti 10s (→)',
    mute: 'Muto (M)', chatTitle: 'Scegli quale chat vedere mentre riavvolgi', speed: 'Velocità', quality: 'Qualità',
    goLive: '● TORNA LIVE', goLiveTitle: 'Torna alla diretta (L)', fullscreen: 'Schermo intero', source: 'Sorgente',
    bufChat: 'Chat registrata', bufStarting: 'Avvio del rewind locale…', bufLabel: 'VOD di questa live non disponibile · rewind locale',
    bufTitle: 'Il VOD di questa live non è disponibile: il rewind copre solo da quando hai aperto la pagina',
    recChatFoot: 'Chat disponibile solo da quando hai aperto la pagina. Per scrivere, premi «Chat live».',
    bufQuality: 'Qualità della registrazione (vale dai prossimi secondi)',
  } : {
    vodChat: 'VOD chat', liveChatBtn: 'Live chat ↗', liveChatTitle: 'Show the live chat',
    chatFoot: 'You are watching the chat from that moment. Switch to the live chat to type.',
    deletedUser: '(deleted user)', noVods: 'Rewind unavailable: Twitch does not offer the VOD of this stream',
    subOnly: 'Rewind unavailable: VODs are for subscribers only', loading: 'Loading rewind…',
    behind: 'behind live', play: 'Play/Pause (space)', back: 'Back 10s (←)', fwd: 'Forward 10s (→)',
    mute: 'Mute (M)', chatTitle: 'Choose which chat to show while rewinding', speed: 'Speed', quality: 'Quality',
    goLive: '● BACK TO LIVE', goLiveTitle: 'Back to live (L)', fullscreen: 'Fullscreen', source: 'Source',
    bufChat: 'Recorded chat', bufStarting: 'Starting local rewind…', bufLabel: 'No VOD available for this stream · local rewind',
    bufTitle: 'The VOD of this stream is not available: the rewind only goes back to when you opened the page',
    recChatFoot: 'Chat available only from when you opened the page. To type, press “Live chat”.',
    bufQuality: 'Recording quality (applies from the next few seconds)',
  };

  function channelFromUrl() {
    const m = location.pathname.match(/^\/([a-zA-Z0-9_]{2,25})\/?$/);
    if (!m) return null;
    const login = m[1].toLowerCase();
    return RESERVED.has(login) ? null : login;
  }

  function authToken() {
    const m = document.cookie.match(/(?:^|;\s*)auth-token=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  async function gql(query, useAuth = false) {
    const headers = { 'Client-ID': CLIENT_ID, 'Content-Type': 'application/json' };
    const tok = useAuth && authToken();
    if (tok) headers.Authorization = 'OAuth ' + tok;
    const r = await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers, body: JSON.stringify({ query }) });
    if (!r.ok) throw new Error('gql ' + r.status);
    const j = await r.json();
    if (j.errors && !j.data) throw new Error(j.errors[0].message);
    return j.data;
  }

  async function fetchStreamInfo(login) {
    const d = await gql(`{ user(login:${q(login)}){ id stream{ id createdAt archiveVideo{ id status createdAt seekPreviewsURL } } } }`);
    const s = d.user && d.user.stream;
    if (!s) return { live: false };
    return {
      live: true,
      streamId: s.id,
      start: Date.parse(s.createdAt),
      vod: s.archiveVideo ? {
        id: s.archiveVideo.id,
        start: Date.parse(s.archiveVideo.createdAt),
        previews: s.archiveVideo.seekPreviewsURL,
      } : null,
    };
  }

  // Returns the usher master playlist URL, or null when the VOD is not viewable (e.g. sub-only and you're not a sub).
  async function vodPlaylist(vodId) {
    const attempts = authToken() ? [true, false] : [false];
    for (const useAuth of attempts) {
      try {
        const d = await gql(`{ videoPlaybackAccessToken(id:${q(vodId)}, params:{platform:"web", playerBackend:"mediaplayer", playerType:"site"}){ value signature } }`, useAuth);
        const t = d.videoPlaybackAccessToken;
        if (!t) continue;
        try { if (JSON.parse(t.value).authorization.forbidden) continue; } catch {}
        const url = `https://usher.ttvnw.net/vod/${vodId}.m3u8?allow_source=true&player=twitchweb&playlist_include_framerate=true` +
          `&p=${Math.floor(Math.random() * 1e7)}&token=${encodeURIComponent(t.value)}&sig=${t.signature}`;
        const r = await fetch(url);
        if (r.ok) return url;
      } catch {}
    }
    return null;
  }

  // Returns the live master playlist URL, or null.
  async function livePlaylist(login) {
    const attempts = authToken() ? [true, false] : [false];
    for (const useAuth of attempts) {
      try {
        const d = await gql(`{ streamPlaybackAccessToken(channelName:${q(login)}, params:{platform:"web", playerBackend:"mediaplayer", playerType:"site"}){ value signature } }`, useAuth);
        const t = d.streamPlaybackAccessToken;
        if (!t) continue;
        try { if (JSON.parse(t.value).authorization.forbidden) continue; } catch {}
        return `https://usher.ttvnw.net/api/channel/hls/${login}.m3u8?allow_source=true&player=twitchweb&playlist_include_framerate=true` +
          `&p=${Math.floor(Math.random() * 1e7)}&token=${encodeURIComponent(t.value)}&sig=${t.signature}`;
      } catch {}
    }
    return null;
  }

  // ---------- unlisted recording of the current stream ----------
  // Some channels save VODs but Twitch does not list the one of the stream in progress (archiveVideo is
  // null). The recording is on the VOD CDN anyway, in a folder named after the channel, the stream id and
  // its start time. Returns a master playlist (blob: URL) for it, or null.
  // The CDN does not check who is asking, so we do: if this viewer can't watch the channel's latest VOD
  // (e.g. sub-only) or the live stream itself, or there is no past VOD to tell from, it is not used.
  async function unlistedPlaylist(login, info) {
    const get = (url) => fetch(url, { signal: AbortSignal.timeout(8000) });
    try {
      const d = await gql(`{ user(login:${q(login)}){ videos(first:5, type:ARCHIVE, sort:TIME){ edges{ node{ id seekPreviewsURL } } } } }`);
      const past = ((d.user && d.user.videos && d.user.videos.edges) || []).map((e) => e.node);
      if (!past.length || !(await vodPlaylist(past[0].id))) return null;
      const hosts = new Set();
      for (const v of past) { try { hosts.add(new URL(v.seekPreviewsURL).host); } catch {} }

      const name = `${login}_${info.streamId}_${Math.floor(info.start / 1000)}`;
      const sha = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(name)));
      const hash = [...sha].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
      const exists = (url) => get(url).then((r) => r.ok, () => false);
      let base = null;
      for (const h of hosts) {
        const b = `https://${h}/${hash}_${name}/`;
        if (await exists(b + 'chunked/index-dvr.m3u8')) { base = b; break; }
      }
      if (!base) return null;

      // the live master playlist has the same renditions: take their names, sizes and codecs from it
      const live = await livePlaylist(login);
      const r = live && await get(live);
      if (!r || !r.ok) return null;
      const media = {}, variants = [];
      for (const l of (await r.text()).split(/\r?\n/)) {
        if (l.startsWith('#EXT-X-MEDIA:')) media[hlsAttrs(l)['GROUP-ID']] = l;
        else if (l.startsWith('#EXT-X-STREAM-INF:')) {
          const id = hlsAttrs(l).VIDEO;
          if (id) variants.push({ id, inf: l, url: `${base}${id}/index-dvr.m3u8` });
        }
      }
      const ok = await Promise.all(variants.map((v) => exists(v.url)));
      const lines = variants.filter((_, i) => ok[i]).flatMap((v) => [media[v.id], v.inf, v.url]).filter(Boolean);
      if (!lines.length) return null;
      return URL.createObjectURL(new Blob([['#EXTM3U', ...lines, ''].join('\n')], { type: 'application/vnd.apple.mpegurl' }));
    } catch { return null; }
  }

  // ---------- local rewind buffer (channels without a usable VOD) ----------
  // Records the live HLS stream while the page is open and serves it back to hls.js as a sliding live
  // playlist. Segments are written to IndexedDB (one recording per channel and stream), so the rewind
  // survives a reload, a closed tab or a trip to another channel; only the segment list stays in memory.
  const BUF_ORIGIN = 'https://trw-buffer.invalid/';
  const BUF_POLL_MS = 2000;
  const BUF_QUALITIES = [160, 360, 480, 720, 1080, 0]; // 0 = source
  const MB = 1048576;
  const REC_MAX_AGE = 12 * 3600000;  // recordings untouched for this long are deleted

  const resolveUrl = (u, base) => { try { return new URL(u, base).href; } catch { return u; } };
  const hlsAttrs = (s) => {
    const o = {};
    s.replace(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g, (_, k, v) => { o[k] = v.replace(/^"|"$/g, ''); });
    return o;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // IndexedDB on twitch.tv. Keys start with the recording id, so [id] .. [id, []] spans one recording.
  const RecDB = {
    p: null,
    open() {
      if (!this.p) {
        this.p = new Promise((res) => {
          let req;
          try { req = indexedDB.open('trw-rewind', 1); } catch { res(null); return; }
          req.onupgradeneeded = () => {
            const db = req.result;
            db.createObjectStore('recs', { keyPath: 'id' });
            db.createObjectStore('segs', { keyPath: ['rec', 'n'] });
            db.createObjectStore('maps', { keyPath: ['rec', 'id'] });
            db.createObjectStore('chat', { keyPath: ['rec', 't', 'id'] });
          };
          req.onsuccess = () => res(req.result);
          req.onerror = req.onblocked = () => res(null);
        });
      }
      return this.p;
    },
    async tx(stores, mode, fn) {
      const db = await this.open();
      if (!db) throw new Error('no db');
      return new Promise((res, rej) => {
        const t = db.transaction(stores, mode);
        const out = fn(t);
        const val = (o) => (o instanceof IDBRequest ? o.result : Array.isArray(o) ? o.map(val) : o);
        t.oncomplete = () => res(val(out));
        t.onerror = t.onabort = () => rej(t.error);
      });
    },
    range: (id, upTo) => IDBKeyRange.bound([id], upTo === undefined ? [id, []] : [id, upTo]),
    remove(id) {
      return this.tx(['recs', 'segs', 'maps', 'chat'], 'readwrite', (t) => {
        t.objectStore('recs').delete(id);
        for (const s of ['segs', 'maps', 'chat']) t.objectStore(s).delete(this.range(id));
      });
    },
    // Old streams of this channel, recordings not touched for hours, then the oldest ones over the cap.
    async cleanup(keepId, login) {
      try {
        const recs = await this.tx(['recs'], 'readonly', (t) => t.objectStore('recs').getAll());
        const cap = Math.max(256, store.get('buffer-total-mb', 4096)) * MB;
        const drop = new Set();
        for (const r of recs) {
          if (r.id === keepId) continue;
          if (r.login === login || Date.now() - r.updated > REC_MAX_AGE) drop.add(r.id);
        }
        let total = 0;
        const keep = recs.filter((r) => !drop.has(r.id))
          .sort((a, b) => (b.id === keepId) - (a.id === keepId) || b.updated - a.updated);
        for (const r of keep) { total += r.bytes || 0; if (total > cap && r.id !== keepId) drop.add(r.id); }
        for (const id of drop) await this.remove(id);
      } catch {}
    },
  };

  class LiveBuffer {
    constructor(login, streamId, origin) {
      this.login = login;
      this.streamId = streamId;
      this.id = login + ':' + streamId;
      this.origin = origin;        // stream start (ms): the timeline is seconds since then
      this.segs = [];              // { n, dur, pdt, size, disc, map, blob } (blob only until it is on disk)
      this.maps = new Map();       // init segments (fMP4 streams), url -> Blob
      this.n = 0;                  // our own media sequence
      this.discSeq = 0;
      this.bytes = 0;
      this.lastSrc = -1;           // last source media sequence number we saw
      this.forceDisc = false;
      this.skew = null;            // local clock - stream clock, measured at the last append
      this.variants = [];
      this.quality = store.get('buffer-quality', 480);
      this.maxSec = Math.max(1, store.get('buffer-minutes', 120)) * 60;
      this.maxBytes = Math.max(64, store.get('buffer-mb', 2048)) * MB;
      this.persist = false;
      this.owner = false;          // only one tab per recording fetches the stream
      this.version = 0;            // bumped on every change, for the playlist cache
      this.failed = false;
      this.dead = false;
      this.chat = new ChatRecorder(login, origin, this.id);
      this.timers = [];
      this.init();
    }
    get ready() { return this.segs.length > 0; }
    get startTime() { return this.segs.length ? (this.segs[0].pdt - this.origin) / 1000 : 0; }
    get endTime() {
      const l = this.segs[this.segs.length - 1];
      return l ? (l.pdt + l.dur * 1000 - this.origin) / 1000 : 0;
    }
    // The live point on our timeline, from the stream clock (immune to a wrong local clock).
    get liveTime() {
      return this.skew == null ? this.endTime : Math.max(this.endTime, (Date.now() - this.skew - this.origin) / 1000);
    }
    // Holes in the recording (page closed, ads, network), as [from, to] on our timeline.
    gaps() {
      const out = [];
      for (let i = 1; i < this.segs.length; i++) {
        const p = this.segs[i - 1], s = this.segs[i];
        const end = p.pdt + p.dur * 1000;
        if (s.pdt - end > 3000) out.push([(end - this.origin) / 1000, (s.pdt - this.origin) / 1000]);
      }
      return out;
    }
    // A time inside a hole moves to the end of the hole.
    snap(t) {
      for (const [a, b] of this.gaps()) if (t > a && t < b) return b;
      return t;
    }

    async init() {
      this.persist = !!(await RecDB.open());
      if (this.dead) return;
      if (!this.persist) { this.maxBytes = Math.min(this.maxBytes, 512 * MB); this.becomeOwner(); return; }
      await this.load();
      if (this.dead) return;
      RecDB.cleanup(this.id, this.login);
      this.timers.push(setInterval(() => RecDB.cleanup(this.id, this.login), 10 * 60000));
      // another tab may already record this stream: follow its writes until we get the lock
      this.timers.push(setInterval(() => { if (!this.owner) this.load(); }, 5000));
      if (!navigator.locks) { this.becomeOwner(); return; }
      this.lockAbort = new AbortController();
      navigator.locks.request('trw-rec:' + this.id, { signal: this.lockAbort.signal }, async () => {
        if (this.dead) return;
        await this.load();
        this.becomeOwner();
        await new Promise((r) => { this.releaseLock = r; });
      }).catch(() => {});
    }
    becomeOwner() {
      if (this.dead || this.owner) return;
      this.owner = true;
      this.forceDisc = true;
      this.lastSrc = -1;
      this.loop();
    }

    // Reads the segment list (not the video data) of this recording from disk.
    async load() {
      try {
        const [rec, segs, maps] = await RecDB.tx(['recs', 'segs', 'maps'], 'readonly', (t) => {
          const r = RecDB.range(this.id);
          return [t.objectStore('recs').get(this.id), t.objectStore('segs').getAll(r), t.objectStore('maps').getAll(r)];
        });
        if (this.dead || this.owner && this.segs.length) return;
        this.segs = segs.map((s) => ({ n: s.n, dur: s.dur, pdt: s.pdt, size: s.size, disc: s.disc, map: s.map, blob: null }));
        this.maps = new Map(maps.map((m) => [m.id, m.blob]));
        this.discSeq = rec ? rec.discSeq : 0;
        this.bytes = this.segs.reduce((a, s) => a + s.size, 0);
        if (this.segs.length) {
          this.n = Math.max(this.n, this.segs[this.segs.length - 1].n + 1);
          if (this.segs[0].disc) { this.segs[0].disc = false; this.discSeq++; }
        }
        this.version++;
      } catch {}
    }
    meta() {
      return { id: this.id, login: this.login, streamId: this.streamId, origin: this.origin,
        updated: Date.now(), bytes: this.bytes, discSeq: this.discSeq };
    }
    save(seg) {
      RecDB.tx(['segs', 'recs'], 'readwrite', (t) => {
        t.objectStore('segs').put({ rec: this.id, n: seg.n, dur: seg.dur, pdt: seg.pdt, size: seg.size,
          disc: seg.disc, map: seg.map, blob: seg.blob });
        t.objectStore('recs').put(this.meta());
      }).then(() => { seg.blob = null; }, () => {
        // disk full or storage blocked: keep recording in memory, with a smaller cap
        this.persist = false;
        this.maxBytes = Math.min(this.maxBytes, 512 * MB);
      });
    }

    async openMaster() {
      const url = await livePlaylist(this.login);
      if (!url) return false;
      const r = await fetch(url);
      if (!r.ok) return false;
      const text = await r.text();
      const names = {};
      const vars = [];
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.startsWith('#EXT-X-MEDIA:')) { const a = hlsAttrs(l); names[a['GROUP-ID']] = a.NAME; }
        else if (l.startsWith('#EXT-X-STREAM-INF:')) {
          const a = hlsAttrs(l);
          const uri = lines[i + 1];
          if (!uri || uri.startsWith('#')) continue;
          const h = a.RESOLUTION ? +a.RESOLUTION.split('x')[1] : 0;
          if (!h) continue; // audio only
          vars.push({ url: resolveUrl(uri, url), height: h, bw: +a.BANDWIDTH || 0, name: names[a.VIDEO] || h + 'p', source: a.VIDEO === 'chunked' });
        }
      }
      if (!vars.length) return false;
      vars.sort((a, b) => a.height - b.height || a.bw - b.bw);
      this.variants = vars;
      this.pickVariant();
      return true;
    }
    pickVariant() {
      const v = this.variants;
      const want = this.quality;
      let pick = want === 0 ? v.find((x) => x.source) || v[v.length - 1] : null;
      if (!pick) pick = [...v].reverse().find((x) => x.height <= want) || v[0];
      if (this.variant && this.variant.url !== pick.url) this.forceDisc = true;
      this.variant = pick;
    }
    setQuality(h) {
      this.quality = h;
      store.set('buffer-quality', h);
      if (this.variants.length) this.pickVariant();
    }

    async loop() {
      let fails = 0;
      while (!this.dead) {
        const t0 = Date.now();
        try {
          if (!this.variant && !(await this.openMaster())) throw new Error('master');
          await this.poll();
          fails = 0;
        } catch {
          fails++;
          this.variant = null; // token may have expired: ask for a new one
          if (fails >= 5 && !this.ready) this.failed = true;
          await sleep(Math.min(30000, 2000 * fails));
          continue;
        }
        await sleep(Math.max(250, BUF_POLL_MS - (Date.now() - t0)));
      }
    }

    async poll() {
      const base = this.variant.url;
      const r = await fetch(base);
      if (!r.ok) throw new Error('media ' + r.status);
      const lines = (await r.text()).split(/\r?\n/);
      if (this.dead || this.variant == null || this.variant.url !== base) return;
      let seq = 0, pdt = null, dur = 0, title = '', disc = false, map = null;
      const list = [];
      for (const l of lines) {
        if (l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = +l.slice(22);
        else if (l.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) pdt = Date.parse(l.slice(25));
        else if (l.startsWith('#EXTINF:')) { const c = l.indexOf(','); dur = parseFloat(l.slice(8)); title = c >= 0 ? l.slice(c + 1).trim() : ''; }
        else if (l === '#EXT-X-DISCONTINUITY') disc = true;
        else if (l.startsWith('#EXT-X-MAP:')) map = resolveUrl(hlsAttrs(l.slice(11)).URI, base);
        else if (l && !l.startsWith('#')) {
          list.push({ src: seq++, url: resolveUrl(l, base), dur, pdt, disc, map, ad: !!title && !/live/i.test(title) });
          pdt = null; disc = false; title = '';
        }
      }
      for (const s of list) {
        if (this.dead) return;
        if (s.src <= this.lastSrc) continue;
        if (this.lastSrc >= 0 && s.src !== this.lastSrc + 1) this.forceDisc = true; // missed segments
        this.lastSrc = s.src;
        if (s.ad) { this.forceDisc = true; continue; } // stitched ads are not part of the stream
        const prev = this.segs[this.segs.length - 1];
        const segPdt = s.pdt != null ? s.pdt : prev ? prev.pdt + prev.dur * 1000 : Date.now();
        if (prev && segPdt < prev.pdt + prev.dur * 500) continue; // already have it (e.g. after a reload)
        let mapId = null;
        if (s.map) {
          mapId = s.map;
          if (!this.maps.has(mapId)) {
            const mr = await fetch(s.map);
            if (!mr.ok) throw new Error('map ' + mr.status);
            const mb = await mr.blob();
            this.maps.set(mapId, mb);
            if (this.persist) RecDB.tx(['maps'], 'readwrite', (t) => t.objectStore('maps').put({ rec: this.id, id: mapId, blob: mb })).catch(() => {});
          }
        }
        const sr = await fetch(s.url);
        if (!sr.ok) { this.forceDisc = true; continue; }
        const blob = await sr.blob();
        if (this.dead) return;
        const gap = prev && Math.abs(segPdt - (prev.pdt + prev.dur * 1000)) > 1500;
        const mapChanged = prev && prev.map !== mapId;
        const seg = { n: this.n++, dur: s.dur, pdt: segPdt, size: blob.size, map: mapId, blob,
          disc: !!prev && (s.disc || this.forceDisc || gap || mapChanged) };
        this.segs.push(seg);
        this.forceDisc = false;
        this.bytes += blob.size;
        this.skew = Date.now() - (segPdt + s.dur * 1000);
        this.version++;
        if (this.persist) this.save(seg);
      }
      this.evict();
    }

    evict() {
      const end = this.endTime;
      let lastN = null;
      while (this.segs.length > 1 && (end - this.startTime > this.maxSec || this.bytes > this.maxBytes)) {
        const s = this.segs.shift();
        this.bytes -= s.size;
        if (s.disc) this.discSeq++;
        lastN = s.n;
      }
      // the first segment can't start with a discontinuity tag without counting it
      if (this.segs.length && this.segs[0].disc) { this.segs[0].disc = false; this.discSeq++; }
      if (lastN == null) return;
      this.version++;
      const used = new Set(this.segs.map((s) => s.map));
      const goneMaps = [...this.maps.keys()].filter((k) => !used.has(k));
      for (const k of goneMaps) this.maps.delete(k);
      const chatBefore = this.startTime - 30;
      this.chat.evict(chatBefore);
      if (this.persist) {
        RecDB.tx(['segs', 'maps', 'chat', 'recs'], 'readwrite', (t) => {
          t.objectStore('segs').delete(RecDB.range(this.id, lastN));
          for (const k of goneMaps) t.objectStore('maps').delete([this.id, k]);
          t.objectStore('chat').delete(RecDB.range(this.id, chatBefore));
          t.objectStore('recs').put(this.meta());
        }).catch(() => {});
      }
    }

    // Position in the playlist we hand to hls.js (it starts at 0 on the first segment it loads).
    playlistPosition(t) {
      const ms = this.origin + t * 1000;
      let pos = 0;
      for (const s of this.segs) {
        if (ms < s.pdt + s.dur * 1000) return pos + Math.max(0, (ms - s.pdt) / 1000);
        pos += s.dur;
      }
      return pos;
    }

    playlist() {
      if (this.plCache && this.plCache.v === this.version) return this.plCache.text;
      let target = 2;
      for (const s of this.segs) if (s.dur > target) target = s.dur;
      const out = ['#EXTM3U', '#EXT-X-VERSION:6', '#EXT-X-TARGETDURATION:' + Math.ceil(target),
        '#EXT-X-MEDIA-SEQUENCE:' + (this.segs.length ? this.segs[0].n : this.n),
        '#EXT-X-DISCONTINUITY-SEQUENCE:' + this.discSeq];
      const mapIdx = new Map([...this.maps.keys()].map((k, i) => [k, i]));
      let lastMap = null;
      for (const s of this.segs) {
        if (s.disc) out.push('#EXT-X-DISCONTINUITY');
        if (s.map && (s.map !== lastMap || s.disc)) out.push(`#EXT-X-MAP:URI="${BUF_ORIGIN}map/${mapIdx.get(s.map)}.mp4"`);
        lastMap = s.map;
        out.push('#EXT-X-PROGRAM-DATE-TIME:' + new Date(s.pdt).toISOString(), `#EXTINF:${s.dur.toFixed(3)},`, `${BUF_ORIGIN}seg/${s.n}.ts`);
      }
      const text = out.join('\n') + '\n';
      this.plCache = { v: this.version, text };
      return text;
    }

    // Serves our fake URLs: the playlist as text, segments as ArrayBuffers. null = gone.
    async serve(url) {
      const path = url.slice(BUF_ORIGIN.length).split('?')[0];
      if (path === 'live.m3u8') return this.playlist();
      let m = path.match(/^seg\/(\d+)\.ts$/);
      if (m) {
        const n = +m[1];
        const s = this.segs.length ? this.segs[n - this.segs[0].n] : null;
        if (!s || s.n !== n) return null;
        if (s.blob) return s.blob.arrayBuffer();
        const row = await RecDB.tx(['segs'], 'readonly', (t) => t.objectStore('segs').get([this.id, n]));
        return row && row.blob ? row.blob.arrayBuffer() : null;
      }
      m = path.match(/^map\/(\d+)\.mp4$/);
      if (m) { const b = [...this.maps.values()][+m[1]]; return b ? b.arrayBuffer() : null; }
      return null;
    }

    // A hls.js loader class that answers from this buffer.
    loaderClass() {
      const buf = this;
      return class BufferLoader {
        constructor() { this.context = null; this.aborted = false; this.stats = BufferLoader.newStats(); }
        static newStats() {
          return { aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0,
            loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } };
        }
        load(context, _config, callbacks) {
          this.context = context;
          const st = this.stats;
          st.loading.start = performance.now();
          buf.serve(context.url).then((data) => {
            if (this.aborted) return;
            const now = performance.now();
            if (data == null) { callbacks.onError({ code: 404, text: 'Not in the rewind buffer' }, context, null, st); return; }
            if (typeof data !== 'string' && context.rangeEnd) data = data.slice(context.rangeStart || 0, context.rangeEnd);
            st.loading.first = st.loading.end = now;
            st.loaded = st.total = typeof data === 'string' ? data.length : data.byteLength;
            callbacks.onSuccess({ url: context.url, data }, st, context, null);
          }, (err) => {
            if (!this.aborted) callbacks.onError({ code: 0, text: String(err) }, context, null, st);
          });
        }
        abort() { this.aborted = true; this.stats.aborted = true; }
        destroy() { this.abort(); }
        getCacheAge() { return null; }
        getResponseHeader() { return null; }
      };
    }

    // Stops recording; what is on disk stays there for the next visit.
    destroy() {
      this.dead = true;
      this.timers.forEach(clearInterval);
      if (this.releaseLock) this.releaseLock();
      if (this.lockAbort) this.lockAbort.abort();
      this.chat.destroy();
      this.segs = [];
      this.maps.clear();
    }
  }

  // ---------- live chat recorder (anonymous IRC), replayed with the local buffer ----------
  class ChatRecorder {
    constructor(login, origin, recId) {
      this.login = login;
      this.origin = origin;
      this.recId = recId;
      this.msgs = [];   // same shape as GQL video comments, sorted by contentOffsetSeconds
      this.ids = new Set();
      this.base = 0;    // global index of msgs[0]
      this.unsaved = [];
      this.dead = false;
      this.retry = 0;
      this.load();
      this.flushT = setInterval(() => this.flush(), 5000);
      this.connect();
    }
    async load() {
      try {
        const rows = await RecDB.tx(['chat'], 'readonly', (t) => t.objectStore('chat').getAll(RecDB.range(this.recId)));
        if (this.dead) return;
        for (const r of rows) this.insert(r.node);
      } catch {}
    }
    flush() {
      if (!this.unsaved.length) return;
      const batch = this.unsaved;
      this.unsaved = [];
      RecDB.tx(['chat'], 'readwrite', (t) => {
        const os = t.objectStore('chat');
        for (const node of batch) os.put({ rec: this.recId, t: node.contentOffsetSeconds, id: node.id, node });
      }).catch(() => {});
    }
    connect() {
      if (this.dead) return;
      let ws;
      try { ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443'); } catch { this.reconnect(); return; }
      this.ws = ws;
      ws.onopen = () => {
        this.retry = 0;
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        ws.send('PASS SCHMOOPIIE');
        ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 80000));
        ws.send('JOIN #' + this.login);
      };
      ws.onmessage = (e) => {
        for (const line of String(e.data).split('\r\n')) {
          if (!line) continue;
          if (line.startsWith('PING')) { ws.send('PONG' + line.slice(4)); continue; }
          this.onLine(line);
        }
      };
      ws.onclose = () => { if (this.ws === ws) this.reconnect(); };
    }
    reconnect() {
      if (this.dead) return;
      this.retry++;
      setTimeout(() => this.connect(), Math.min(30000, 1000 * 2 ** Math.min(this.retry, 5)));
    }
    onLine(line) {
      const tags = {};
      let rest = line;
      if (rest[0] === '@') {
        const sp = rest.indexOf(' ');
        for (const kv of rest.slice(1, sp).split(';')) {
          const i = kv.indexOf('=');
          tags[kv.slice(0, i)] = kv.slice(i + 1).replace(/\\(.)/g, (_, c) => ({ s: ' ', ':': ';', '\\': '\\', r: '\r', n: '\n' }[c] || c));
        }
        rest = rest.slice(sp + 1);
      }
      const m = rest.match(/^:([^!\s]+)\S* PRIVMSG #\S+ :([\s\S]*)$/);
      if (!m) return;
      let text = m[2];
      const action = /^\x01ACTION ([\s\S]*)\x01$/.exec(text);
      if (action) text = action[1];
      const ts = +tags['tmi-sent-ts'] || Date.now();
      // emote ranges are in code points
      const chars = Array.from(text);
      const ranges = [];
      for (const part of (tags.emotes || '').split('/')) {
        const [id, pos] = part.split(':');
        if (!id || !pos) continue;
        for (const p of pos.split(',')) { const [a, b] = p.split('-').map(Number); ranges.push({ a, b, id }); }
      }
      ranges.sort((x, y) => x.a - y.a);
      const fragments = [];
      let at = 0;
      for (const r of ranges) {
        if (r.a < at || r.b >= chars.length) continue;
        if (r.a > at) fragments.push({ text: chars.slice(at, r.a).join(''), emote: null });
        fragments.push({ text: chars.slice(r.a, r.b + 1).join(''), emote: { emoteID: r.id } });
        at = r.b + 1;
      }
      if (at < chars.length) fragments.push({ text: chars.slice(at).join(''), emote: null });
      const node = {
        id: tags.id || ts + m[1],
        contentOffsetSeconds: (ts - this.origin) / 1000,
        commenter: { displayName: tags['display-name'] || m[1], login: m[1] },
        message: {
          userColor: tags.color || null,
          fragments,
          userBadges: (tags.badges || '').split(',').filter(Boolean).map((b) => { const [setID, version] = b.split('/'); return { setID, version }; }),
        },
      };
      if (this.insert(node)) this.unsaved.push(node);
    }
    // keeps the list sorted (messages almost always arrive in order); false if already there
    insert(node) {
      if (this.ids.has(node.id)) return false;
      this.ids.add(node.id);
      let i = this.msgs.length;
      while (i > 0 && this.msgs[i - 1].contentOffsetSeconds > node.contentOffsetSeconds) i--;
      this.msgs.splice(i, 0, node);
      return true;
    }
    evict(beforeT) {
      let k = 0;
      while (k < this.msgs.length && this.msgs[k].contentOffsetSeconds < beforeT) this.ids.delete(this.msgs[k++].id);
      if (k) { this.msgs.splice(0, k); this.base += k; }
    }
    // global index of the first message at or after t
    indexAt(t) {
      let lo = 0, hi = this.msgs.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (this.msgs[mid].contentOffsetSeconds < t) lo = mid + 1; else hi = mid; }
      return this.base + lo;
    }
    get(i) { return i < this.base ? null : this.msgs[i - this.base] || null; }
    destroy() {
      this.flush();
      this.dead = true;
      clearInterval(this.flushT);
      const ws = this.ws;
      this.ws = null;
      if (ws) try { ws.close(); } catch {}
      this.msgs = [];
      this.ids.clear();
    }
  }

  // ---------- seek preview thumbnails (storyboards; often not ready while recording) ----------
  class Storyboard {
    constructor(url) { this.url = url; this.board = null; this.nextTry = 0; }
    async refresh() {
      if (!this.url || Date.now() < this.nextTry) return;
      this.nextTry = Date.now() + 5 * 60000;
      try {
        const r = await fetch(this.url);
        if (!r.ok) return;
        const list = await r.json();
        const b = list.find((x) => x.quality === 'high') || list[list.length - 1];
        if (b && b.images && b.images.length) {
          this.base = this.url.slice(0, this.url.lastIndexOf('/') + 1);
          this.board = b;
        }
      } catch {}
    }
    frame(t) {
      const b = this.board;
      if (!b) return null;
      const idx = Math.floor(t / b.interval);
      if (idx >= b.count) return null;
      const per = b.cols * b.rows;
      const img = b.images[Math.floor(idx / per)];
      if (!img) return null;
      const p = idx % per;
      return { src: this.base + img, x: (p % b.cols) * b.width, y: Math.floor(p / b.cols) * b.height, w: b.width, h: b.height };
    }
  }

  // ---------- seek bar (shared by live mode and rewind mode) ----------
  function createSeekBar({ getState, onSeek, storyboard, showLabels }) {
    const root = $el('div', 'trw-seek');
    root.innerHTML = `
      ${showLabels ? '<div class="trw-labels"><span class="trw-cur"></span><span class="trw-tot"></span></div>' : ''}
      <div class="trw-track">
        <div class="trw-gaps"></div>
        <div class="trw-unavail"></div>
        <div class="trw-progress"></div>
        <div class="trw-knob"></div>
      </div>
      <div class="trw-tip"><div class="trw-thumb"></div><span></span></div>`;
    const track = root.querySelector('.trw-track');
    const prog = root.querySelector('.trw-progress');
    const knob = root.querySelector('.trw-knob');
    const unavail = root.querySelector('.trw-unavail');
    const gapsEl = root.querySelector('.trw-gaps');
    let gapsKey = '';
    const tip = root.querySelector('.trw-tip');
    const tipText = tip.querySelector('span');
    const thumb = tip.querySelector('.trw-thumb');
    const cur = root.querySelector('.trw-cur');
    const tot = root.querySelector('.trw-tot');
    let dragging = false;

    const timeAt = (clientX) => {
      const r = track.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      const st = getState(), min = st.min || 0;
      return { f, t: min + f * (st.max - min) };
    };
    const showTip = (clientX) => {
      const { f, t } = timeAt(clientX);
      const st = getState();
      tipText.textContent = st.max - t < (st.margin || LIVE_MARGIN) ? 'LIVE' : fmt(t);
      const fr = storyboard && storyboard.frame(t);
      if (fr) {
        thumb.style.display = 'block';
        thumb.style.width = fr.w + 'px';
        thumb.style.height = fr.h + 'px';
        thumb.style.backgroundImage = `url("${fr.src}")`;
        thumb.style.backgroundPosition = `-${fr.x}px -${fr.y}px`;
      } else thumb.style.display = 'none';
      tip.style.display = 'flex';
      const rr = root.getBoundingClientRect(), tr = track.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      const x = Math.min(rr.width - half, Math.max(half, tr.left - rr.left + f * tr.width));
      tip.style.left = x + 'px';
    };
    track.addEventListener('mousemove', (e) => showTip(e.clientX));
    track.addEventListener('mouseleave', () => { if (!dragging) tip.style.display = 'none'; });
    track.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      dragging = true;
      const move = (ev) => { showTip(ev.clientX); const { f } = timeAt(ev.clientX); prog.style.width = knob.style.left = f * 100 + '%'; };
      const up = (ev) => {
        dragging = false;
        window.removeEventListener('mousemove', move, true);
        window.removeEventListener('mouseup', up, true);
        tip.style.display = 'none';
        onSeek(timeAt(ev.clientX).t);
      };
      window.addEventListener('mousemove', move, true);
      window.addEventListener('mouseup', up, true);
      move(e);
    });
    root.addEventListener('click', (e) => e.stopPropagation());
    root.addEventListener('dblclick', (e) => e.stopPropagation());

    return {
      el: root,
      update() {
        if (dragging) return;
        const { pos, max, avail, label } = getState();
        const min = getState().min || 0, span = max - min;
        const f = span > 0 ? Math.min(1, Math.max(0, (pos - min) / span)) : 1;
        prog.style.width = knob.style.left = f * 100 + '%';
        const a = span > 0 ? Math.min(1, Math.max(0, (avail - min) / span)) : 1;
        unavail.style.left = a * 100 + '%';
        unavail.style.width = (1 - a) * 100 + '%';
        const gaps = (span > 0 && getState().gaps) || [];
        const key = gaps.map((g) => g.map((x) => Math.round(((x - min) / span) * 1000)).join('-')).join(',');
        if (key !== gapsKey) {
          gapsKey = key;
          gapsEl.textContent = '';
          for (const [g0, g1] of gaps) {
            const g = $el('div', 'trw-gap');
            const l = Math.max(0, (g0 - min) / span), r = Math.min(1, (g1 - min) / span);
            g.style.left = l * 100 + '%';
            g.style.width = Math.max(0, r - l) * 100 + '%';
            gapsEl.appendChild(g);
          }
        }
        if (cur) cur.textContent = label || fmt(pos);
        if (tot) tot.textContent = fmt(max);
      },
    };
  }

  // ---------- VOD chat replay ----------
  class ChatReplay {
    constructor(session) {
      this.s = session;
      this.queue = [];        // fetched, not yet shown (sorted by offset)
      this.seen = new Set();
      this.fetchedUntil = -1; // highest offset fetched so far
      this.loading = false;
      this.lastT = null;
      this.badges = null;
      this.panel = null;
    }
    async loadBadges() {
      if (this.badges) return;
      this.badges = new Map();
      try {
        const d = await gql(`{ badges{ setID version imageURL(size:NORMAL) } user(login:${q(this.s.login)}){ broadcastBadges{ setID version imageURL(size:NORMAL) } } }`);
        for (const b of d.badges || []) this.badges.set(b.setID + '/' + b.version, b.imageURL);
        for (const b of (d.user && d.user.broadcastBadges) || []) this.badges.set(b.setID + '/' + b.version, b.imageURL);
      } catch {}
    }
    findChatHost() {
      return document.querySelector('.chat-shell') ||
        document.querySelector('[data-test-selector="chat-room-component-layout"]') ||
        document.querySelector('.stream-chat') ||
        document.querySelector('.chat-room');
    }
    show() {
      const host = this.findChatHost();
      if (!host) return false;
      if (this.panel && this.panel.isConnected && this.panel.parentElement === host) return true;
      this.loadBadges();
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      this.panel = $el('div', 'trw-chat');
      this.panel.innerHTML = `
        <div class="trw-chat-head">
          <span>${this.s.recordedChat() ? T.bufChat : T.vodChat} <b class="trw-chat-time"></b></span>
          <button class="trw-chat-live" title="${T.liveChatTitle}">${T.liveChatBtn}</button>
        </div>
        <div class="trw-chat-list"></div>
        <div class="trw-chat-foot">${this.s.info.vod && this.s.info.vod.unlisted ? T.recChatFoot : T.chatFoot}</div>`;
      this.list = this.panel.querySelector('.trw-chat-list');
      this.timeEl = this.panel.querySelector('.trw-chat-time');
      this.panel.querySelector('.trw-chat-live').addEventListener('click', () => this.s.setChatMode('live'));
      host.appendChild(this.panel);
      this.reset();
      return true;
    }
    hide() { if (this.panel) this.panel.remove(); this.panel = null; this.lastT = null; }
    reset() {
      this.queue = []; this.seen.clear(); this.fetchedUntil = -1; this.lastT = null;
      if (this.list) this.list.textContent = '';
    }
    async fetchFrom(offset) {
      if (this.loading) return;
      this.loading = true;
      const vodId = this.s.info.vod.id;
      try {
        const d = await gql(`{ video(id:${q(vodId)}){ comments(contentOffsetSeconds:${Math.max(0, Math.floor(offset))}){ edges{ node{ id contentOffsetSeconds commenter{ displayName login } message{ userColor fragments{ text emote{ emoteID } } userBadges{ setID version } } } } } } }`);
        if (!this.s.info.vod || this.s.info.vod.id !== vodId) return;
        const edges = (d.video && d.video.comments && d.video.comments.edges) || [];
        let maxOff = offset;
        for (const { node } of edges) {
          maxOff = Math.max(maxOff, node.contentOffsetSeconds);
          if (this.seen.has(node.id)) continue;
          this.seen.add(node.id);
          this.queue.push(node);
        }
        this.queue.sort((a, b) => a.contentOffsetSeconds - b.contentOffsetSeconds);
        // advance; if the page did not move us forward (very busy second / empty page), step ahead
        this.fetchedUntil = Math.max(this.fetchedUntil + 1, maxOff, edges.length ? maxOff : offset + 30);
      } catch {
        this.fetchedUntil = Math.max(this.fetchedUntil, offset + 5);
      } finally {
        this.loading = false;
      }
    }
    render(node) {
      const line = $el('div', 'trw-msg');
      const t = $el('span', 'trw-msg-time'); t.textContent = fmtShort(node.contentOffsetSeconds); line.appendChild(t);
      for (const b of (node.message && node.message.userBadges) || []) {
        const url = b.setID && this.badges && this.badges.get(b.setID + '/' + b.version);
        if (url) { const i = $el('img', 'trw-badge'); i.src = url; i.alt = b.setID; line.appendChild(i); }
      }
      const name = $el('span', 'trw-msg-name');
      name.textContent = node.commenter ? node.commenter.displayName : T.deletedUser;
      if (node.message && node.message.userColor) name.style.color = node.message.userColor;
      line.appendChild(name);
      line.appendChild(document.createTextNode(': '));
      for (const fr of (node.message && node.message.fragments) || []) {
        if (fr.emote && fr.emote.emoteID) {
          const i = $el('img', 'trw-emote');
          i.src = `https://static-cdn.jtvnw.net/emoticons/v2/${fr.emote.emoteID}/default/dark/1.0`;
          i.alt = i.title = fr.text;
          line.appendChild(i);
        } else line.appendChild(document.createTextNode(fr.text));
      }
      return line;
    }
    tick(t) {
      if (!this.panel || !this.panel.isConnected) { if (!this.show()) return; }
      this.timeEl.textContent = fmt(t);
      if (this.lastT != null && (t < this.lastT - 2 || t > this.lastT + 15)) this.reset(); // seek
      if (this.lastT == null) {
        // backfill a bit of context before t
        this.fetchedUntil = Math.max(0, t - 20) - 1;
      }
      const rec = this.s.recordedChat();
      if (rec && this.lastT == null) this.cursor = rec.indexAt(t - 20);
      this.lastT = t;
      const atBottom = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 40;
      let added = false;
      if (rec) {
        // recorded live chat: read straight from memory
        this.cursor = Math.max(this.cursor, rec.base);
        for (let m = rec.get(this.cursor); m && m.contentOffsetSeconds <= t; m = rec.get(++this.cursor)) {
          this.list.appendChild(this.render(m));
          added = true;
        }
      } else if (!this.s.info.vod.unlisted) {
        if (!this.loading && this.fetchedUntil < t + 20) this.fetchFrom(this.fetchedUntil + 1);
        while (this.queue.length && this.queue[0].contentOffsetSeconds <= t) {
          this.list.appendChild(this.render(this.queue.shift()));
          added = true;
        }
      }
      while (this.list.childElementCount > MAX_CHAT_LINES) this.list.firstElementChild.remove();
      if (added && atBottom) this.list.scrollTop = this.list.scrollHeight;
    }
  }

  // ---------- one session per channel page ----------
  class Session {
    constructor(login) {
      this.login = login;
      this.dead = false;
      this.info = null;
      this.playlist = null;     // usher URL, or false when not viewable
      this.buffer = null;       // LiveBuffer, when there is no usable VOD
      this.unlisted = null;     // { streamId, url, tries }: recording Twitch has but does not list
      this.chatRec = null;      // ChatRecorder, for an unlisted recording (its chat can't be fetched)
      this.infoAt = 0;
      this.mode = 'live';       // 'live' | 'rewind'
      this.chatMode = store.get('chat', 'vod'); // chat shown while rewinding: 'vod' | 'live'
      this.chat = new ChatReplay(this);
      this.timers = [];
      this.onKey = this.onKey.bind(this);
      document.addEventListener('keydown', this.onKey, true);
      this.start();
    }

    async start() {
      await this.refreshInfo();
      if (this.dead) return;
      this.timers.push(setInterval(() => this.refreshInfo(), INFO_REFRESH_MS));
      this.timers.push(setInterval(() => this.tick(), 250));
    }

    async refreshInfo() {
      let info;
      try { info = await fetchStreamInfo(this.login); } catch { return; }
      if (this.dead) return;
      if (info.live && !info.vod) {
        await this.findUnlisted(info);
        if (this.dead) { this.dropUnlisted(); return; }
      }
      const prevVod = this.info && this.info.vod && this.info.vod.id;
      this.info = info;
      this.infoAt = Date.now();
      const vodId = info.vod && info.vod.id;
      if (vodId !== prevVod) {
        this.playlist = null;
        this.storyboard = new Storyboard(info.vod && info.vod.previews);
        if (this.mode === 'rewind') this.goLive();
        if (vodId) this.playlist = info.vod.unlisted ? this.unlisted.url : (await vodPlaylist(vodId)) || false;
        if (this.dead) return;
      }
      if (this.storyboard) this.storyboard.refresh();
      this.updateBuffer();
    }

    // Twitch lists no VOD for this stream: look for its recording, a few times (it may have just started).
    async findUnlisted(info) {
      if (!this.unlisted || this.unlisted.streamId !== info.streamId) {
        this.dropUnlisted();
        this.unlisted = { streamId: info.streamId, url: null, tries: 0 };
      }
      const u = this.unlisted;
      if (!u.url && u.tries < 5) { u.tries++; u.url = await unlistedPlaylist(this.login, info); }
      if (u.url) info.vod = { id: 'unlisted:' + info.streamId, start: info.start, previews: null, unlisted: true };
    }
    dropUnlisted() {
      if (this.unlisted && this.unlisted.url) URL.revokeObjectURL(this.unlisted.url);
      this.unlisted = null;
    }

    // No VOD (or one we can't watch): record the stream locally while the page is open.
    updateBuffer() {
      const info = this.info;
      const want = info.live && store.get('buffer', true) && (!info.vod || this.playlist === false);
      if (this.buffer && (!want || this.buffer.streamId !== info.streamId)) {
        if (this.rv && this.rv.source === 'buffer') this.goLive();
        this.buffer.destroy();
        this.buffer = null;
      }
      if (want && !this.buffer) {
        this.buffer = new LiveBuffer(this.login, info.streamId, info.start || Date.now());
      }
      const recId = info.live && info.vod && info.vod.unlisted && store.get('buffer', true)
        ? `${this.login}:${info.streamId}:chat` : null;
      if (this.chatRec && this.chatRec.recId !== recId) { this.chatRec.destroy(); this.chatRec = null; }
      if (recId) {
        if (!this.chatRec) this.chatRec = new ChatRecorder(this.login, info.vod.start, recId);
        // listed among the recordings, so that it gets deleted like them
        RecDB.tx(['recs'], 'readwrite', (t) => t.objectStore('recs').put({ id: recId, login: this.login,
          streamId: info.streamId, origin: info.vod.start, updated: Date.now(), bytes: 0, discSeq: 0 }))
          .then(() => RecDB.cleanup(recId, this.login), () => {});
      }
    }
    // The chat we recorded ourselves for what is being played, or null when it comes from the VOD.
    recordedChat() {
      return this.source() === 'buffer' ? this.buffer.chat : this.chatRec;
    }

    // What the rewind plays: 'vod', 'buffer', or null when nothing is available yet.
    source() {
      if (!this.info || !this.info.live) return null;
      if (this.info.vod && this.playlist) return 'vod';
      if (this.buffer && this.buffer.ready) return 'buffer';
      return null;
    }
    // The live point. VOD: seconds since the VOD started. Buffer: seconds since the stream started.
    liveTime() {
      if (this.source() === 'buffer') return this.buffer.liveTime;
      return this.info && this.info.vod ? (Date.now() - this.info.vod.start) / 1000 : 0;
    }
    // How far the recording reaches (the VOD trails the live edge by a bit).
    availTime() {
      if (this.source() === 'buffer') return this.buffer.endTime;
      if (this.rv && this.rv.video && isFinite(this.rv.video.duration)) return this.rv.video.duration;
      return Math.max(0, this.liveTime() - 45);
    }
    minTime() { return this.source() === 'buffer' ? this.buffer.startTime : 0; }
    margin() { return this.source() === 'buffer' ? 10 : LIVE_MARGIN; }
    barState(pos) {
      const st = { min: this.minTime(), max: this.liveTime(), avail: this.availTime(), margin: this.margin() };
      if (this.source() === 'buffer') st.gaps = this.buffer.gaps();
      st.pos = pos == null ? st.max : pos;
      if (pos == null && this.source() === 'buffer') st.label = `⏺ ${T.bufLabel} ${fmtShort(st.max - st.min)}`;
      return st;
    }
    // Current position of the rewind player on our timeline.
    rewindTime() {
      const rv = this.rv;
      if (!rv) return 0;
      if (rv.source !== 'buffer') return rv.video.currentTime || rv.startT;
      // the segment under the playhead, as hls.js places it, and its program date time
      const ct = rv.video.currentTime;
      if (rv.video.readyState < 1) return rv.startT;
      const frags = this.playerFrags();
      let f = null;
      for (let i = frags.length - 1; i >= 0; i--) if (frags[i].start <= ct + 0.05) { f = frags[i]; break; }
      if (!f || f.programDateTime == null) return rv.startT;
      return (f.programDateTime + Math.min(f.duration, ct - f.start) * 1000 - this.buffer.origin) / 1000;
    }
    playerFrags() {
      const hls = this.rv && this.rv.hls;
      const lvl = hls && hls.levels[Math.max(0, hls.currentLevel)];
      return (lvl && lvl.details && lvl.details.fragments) || [];
    }

    findPlayer() {
      const video = document.querySelector('[data-a-target="video-player"] video') || document.querySelector('.video-player video');
      if (!video) return null;
      // .video-player__container matches the video area exactly (the outer .video-player is taller)
      const container = video.closest('.video-player__container') || video.closest('[data-a-target="video-player"]') ||
        video.closest('.video-player') || video.parentElement;
      return { video, container };
    }

    tick() {
      if (this.dead || !this.info) return;
      if (!this.info.live) { this.detachUi(); return; }
      const p = this.findPlayer();
      if (!p) return;
      // Subscribers get Twitch's own Stream Rewind bar on live streams: leave the player to it.
      // It stays in the DOM while the controls are hidden. A rewind already open is not interrupted.
      if (this.mode === 'live' && p.container.querySelector('[data-a-target="player-seekbar"]')) { this.detachUi(); return; }
      if (!this.ui || this.ui.container !== p.container || !this.ui.bar.el.isConnected) this.attachUi(p);
      this.ui.video = p.video;
      this.ui.bar.update();
      this.updateDisabled();
      if (this.mode === 'rewind') this.tickRewind();
    }

    updateDisabled() {
      const root = this.ui.root;
      let msg = '';
      const src = this.source();
      if (src) msg = '';
      else if (this.info.vod && this.playlist === null) msg = T.loading;
      else if (this.buffer && !this.buffer.failed) msg = T.bufStarting;
      else if (!this.info.vod) msg = T.noVods;
      else msg = T.subOnly;
      root.classList.toggle('trw-disabled', !!msg);
      root.dataset.msg = msg;
      root.title = src === 'buffer' ? T.bufTitle : '';
    }

    attachUi(p) {
      this.detachUi();
      const { container } = p;
      if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
      const root = $el('div', 'trw-livebar');
      const bar = createSeekBar({
        storyboard: { frame: (t) => this.storyboard && this.storyboard.frame(t) },
        showLabels: true,
        getState: () => this.barState(),
        onSeek: (t) => this.seekTo(t),
      });
      root.appendChild(bar.el);
      container.appendChild(root);
      let hideT = 0;
      const wake = () => {
        root.classList.add('trw-visible');
        clearTimeout(hideT);
        hideT = setTimeout(() => { if (!root.matches(':hover')) root.classList.remove('trw-visible'); }, 2500);
      };
      const leave = () => { clearTimeout(hideT); if (!root.matches(':hover')) root.classList.remove('trw-visible'); };
      container.addEventListener('mousemove', wake);
      container.addEventListener('mouseleave', leave);
      this.ui = { container, root, bar, video: p.video, cleanup: () => {
        container.removeEventListener('mousemove', wake);
        container.removeEventListener('mouseleave', leave);
        clearTimeout(hideT);
      } };
    }

    detachUi() {
      if (this.mode === 'rewind') this.goLive();
      if (!this.ui) return;
      this.ui.cleanup();
      this.ui.root.remove();
      this.ui = null;
    }

    seekTo(t) {
      const src = this.source();
      if (!src) return;
      const live = this.liveTime();
      if (live - t < this.margin()) { if (this.mode === 'rewind') this.goLive(); return; }
      t = Math.max(this.minTime(), Math.min(t, this.availTime() - (src === 'buffer' ? 4 : 8)));
      if (src === 'buffer') t = this.buffer.snap(t);
      if (this.mode === 'rewind') { this.seekRewind(t); return; }
      this.enterRewind(t);
    }

    seekRewind(t) {
      const rv = this.rv;
      if (rv.source !== 'buffer') { rv.video.currentTime = t; return; }
      // map our timeline to the player's through the segments' program date times; hls.js can still
      // move its timeline around discontinuities, so check again after the seek (see enterRewind)
      rv.target = t;
      rv.fixes = 0;
      this.seekPlayer(t);
    }
    seekPlayer(t) {
      const frags = this.playerFrags();
      const ms = this.buffer.origin + t * 1000;
      let f = null;
      for (const x of frags) { if (x.programDateTime != null && x.programDateTime <= ms) f = x; else if (f) break; }
      if (!f) f = frags[0];
      if (f) this.rv.video.currentTime = f.start + Math.max(0, Math.min(f.duration, (ms - f.programDateTime) / 1000));
    }

    // ---------- rewind mode ----------
    enterRewind(t) {
      if (!this.ui || !window.Hls || !Hls.isSupported()) return;
      const source = this.source();
      if (!source) return;
      this.mode = 'rewind';
      const twitchVideo = this.ui.video;
      const prevMuted = twitchVideo.muted;
      twitchVideo.muted = true;

      const ov = $el('div', 'trw-overlay');
      ov.innerHTML = `
        <video class="trw-video" playsinline></video>
        <div class="trw-spinner"></div>
        <div class="trw-badge-top">⟲ Rewind · <span class="trw-behind"></span> ${T.behind}</div>
        <div class="trw-controls">
          <div class="trw-barslot"></div>
          <div class="trw-row">
            <button class="trw-btn trw-play" title="${T.play}"></button>
            <button class="trw-btn trw-back" title="${T.back}">↺10</button>
            <button class="trw-btn trw-fwd" title="${T.fwd}">10↻</button>
            <button class="trw-btn trw-mute" title="${T.mute}"></button>
            <input class="trw-vol" type="range" min="0" max="1" step="0.01">
            <span class="trw-time"></span>
            <span class="trw-spacer"></span>
            <button class="trw-btn trw-chatbtn" title="${T.chatTitle}"></button>
            <select class="trw-select trw-speed" title="${T.speed}">
              <option value="1">1x</option><option value="1.25">1.25x</option><option value="1.5">1.5x</option><option value="2">2x</option>
            </select>
            <select class="trw-select trw-quality" title="${T.quality}"></select>
            <button class="trw-golive" title="${T.goLiveTitle}">${T.goLive}</button>
            <button class="trw-btn trw-fs" title="${T.fullscreen}">⛶</button>
          </div>
        </div>`;
      const video = ov.querySelector('.trw-video');
      const $ = (s) => ov.querySelector(s);
      const bar = createSeekBar({
        storyboard: { frame: (x) => this.storyboard && this.storyboard.frame(x) },
        showLabels: false,
        getState: () => this.barState(this.rewindTime()),
        onSeek: (x) => this.seekTo(x),
      });
      $('.trw-barslot').appendChild(bar.el);

      const vol = store.get('volume', twitchVideo.volume || 0.5);
      video.volume = vol;
      video.muted = prevMuted && store.get('muted', false);
      $('.trw-vol').value = vol;

      const hlsConfig = { enableWorker: false, startPosition: t, maxBufferLength: 30, backBufferLength: 90 };
      if (source === 'buffer') {
        Object.assign(hlsConfig, {
          loader: this.buffer.loaderClass(),
          startPosition: this.buffer.playlistPosition(t),
          liveSyncDurationCount: 2,
          liveMaxLatencyDurationCount: Infinity,
          backBufferLength: 30,
        });
      }
      const hls = new Hls(hlsConfig);
      hls.loadSource(source === 'buffer' ? BUF_ORIGIN + 'live.m3u8' : this.playlist);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const sel = $('.trw-quality');
        if (source === 'buffer') {
          // one rendition: the menu picks what gets recorded from now on
          const buf = this.buffer;
          sel.title = T.bufQuality;
          sel.innerHTML = BUF_QUALITIES.filter((h) => !h || buf.variants.some((v) => v.height >= h))
            .map((h) => `<option value="${h}">${h ? h + 'p' : T.source}</option>`).join('');
          sel.value = String(buf.quality);
          video.play().catch(() => { video.muted = true; video.play().catch(() => {}); });
          return;
        }
        sel.innerHTML = '<option value="-1">Auto</option>' + hls.levels.map((l, i) => {
          const fps = l.frameRate && l.frameRate > 31 ? Math.round(l.frameRate) : '';
          const src = l.attrs && l.attrs.VIDEO === 'chunked' ? ` (${T.source})` : '';
          return `<option value="${i}">${l.height ? l.height + 'p' + fps : 'Audio'}${src}</option>`;
        }).join('');
        const want = store.get('quality', -1);
        const idx = want === -1 ? -1 : hls.levels.findIndex((l) => l.height === want);
        hls.currentLevel = idx;
        sel.value = String(idx);
        video.play().catch(() => { video.muted = true; video.play().catch(() => {}); });
      });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
        else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
        else this.goLive();
      });

      const syncPlay = () => { $('.trw-play').textContent = video.paused ? '▶' : '❚❚'; };
      const syncMute = () => { $('.trw-mute').textContent = video.muted || video.volume === 0 ? '🔇' : '🔊'; };
      video.addEventListener('play', syncPlay);
      video.addEventListener('pause', syncPlay);
      video.addEventListener('volumechange', () => { syncMute(); store.set('volume', video.volume); store.set('muted', video.muted); });
      if (source === 'buffer') {
        // hls.js may not start exactly at startPosition on a live playlist, and may shift its timeline
        // at discontinuities: once playing (or after a seek), move to the wanted time if we are off
        const fix = () => {
          const rv = this.rv;
          if (!rv || rv.video !== video || rv.target == null) return;
          if (Math.abs(this.rewindTime() - rv.target) > 2 && rv.fixes < 3) { rv.fixes++; this.seekPlayer(rv.target); }
          else rv.target = null;
        };
        video.addEventListener('playing', fix);
        video.addEventListener('seeked', () => setTimeout(fix, 300));
      }
      video.addEventListener('waiting', () => ov.classList.add('trw-loading'));
      video.addEventListener('playing', () => ov.classList.remove('trw-loading'));
      video.addEventListener('canplay', () => ov.classList.remove('trw-loading'));
      ov.classList.add('trw-loading');
      syncPlay(); syncMute();

      const togglePlay = () => (video.paused ? video.play().catch(() => {}) : video.pause());
      video.addEventListener('click', togglePlay);
      video.addEventListener('dblclick', () => this.toggleFullscreen());
      $('.trw-play').addEventListener('click', togglePlay);
      $('.trw-back').addEventListener('click', () => this.skip(-10));
      $('.trw-fwd').addEventListener('click', () => this.skip(10));
      $('.trw-mute').addEventListener('click', () => { video.muted = !video.muted; if (!video.muted && video.volume === 0) video.volume = 0.5; });
      $('.trw-vol').addEventListener('input', (e) => { video.volume = +e.target.value; video.muted = video.volume === 0; });
      $('.trw-speed').addEventListener('change', (e) => { video.playbackRate = +e.target.value; });
      $('.trw-quality').addEventListener('change', (e) => {
        const i = +e.target.value;
        if (source === 'buffer') { this.buffer.setQuality(i); return; }
        hls.currentLevel = i;
        store.set('quality', i === -1 ? -1 : hls.levels[i].height);
      });
      $('.trw-golive').addEventListener('click', () => this.goLive());
      $('.trw-fs').addEventListener('click', () => this.toggleFullscreen());
      $('.trw-chatbtn').addEventListener('click', () => this.setChatMode(this.chatMode === 'vod' ? 'live' : 'vod'));
      // idle-hide controls
      let idleT = 0;
      const wake = () => { ov.classList.add('trw-active'); clearTimeout(idleT); idleT = setTimeout(() => ov.classList.remove('trw-active'), 3000); };
      ov.addEventListener('mousemove', wake);
      wake();

      this.ui.container.appendChild(ov);
      this.ui.root.style.display = 'none';
      this.rv = { ov, video, hls, bar, prevMuted, twitchVideo, source, startT: t, target: t, fixes: 0 };
      this.renderChatButton();
      this.applyChat();
    }

    tickRewind() {
      const rv = this.rv;
      if (!rv) return;
      // the Twitch player may get re-created; keep the live one muted underneath
      if (this.ui.video !== rv.twitchVideo) { rv.twitchVideo = this.ui.video; }
      if (!rv.twitchVideo.muted) rv.twitchVideo.muted = true;
      if (!rv.ov.isConnected) this.ui.container.appendChild(rv.ov);
      if (this.source() !== rv.source) { this.goLive(); return; }
      rv.bar.update();
      const cur = this.rewindTime();
      const behind = this.liveTime() - cur;
      rv.ov.querySelector('.trw-behind').textContent = '−' + fmtShort(behind);
      rv.ov.querySelector('.trw-time').textContent = `${fmt(cur)} / ${fmt(this.liveTime())}`;
      if (this.chatMode === 'vod') this.chat.tick(cur);
    }

    skip(d) {
      if (this.mode !== 'rewind') return;
      this.seekTo(this.rewindTime() + d);
    }

    goLive() {
      const rv = this.rv;
      this.mode = 'live';
      this.rv = null;
      this.chat.hide();
      if (!rv) return;
      try { rv.hls.destroy(); } catch {}
      rv.ov.remove();
      if (this.ui) {
        this.ui.root.style.display = '';
        const tv = this.ui.video || rv.twitchVideo;
        tv.muted = rv.prevMuted;
        if (tv.paused) tv.play().catch(() => {});
      }
    }

    setChatMode(m) {
      this.chatMode = m;
      store.set('chat', m);
      this.renderChatButton();
      this.applyChat();
    }
    renderChatButton() {
      if (!this.rv) return;
      const b = this.rv.ov.querySelector('.trw-chatbtn');
      b.innerHTML = `💬 Chat: <b>${this.chatMode === 'vod' ? 'VOD' : 'Live'}</b>`;
    }
    applyChat() {
      if (this.mode === 'rewind' && this.chatMode === 'vod') { this.chat.show(); this.chat.reset(); }
      else this.chat.hide();
    }

    toggleFullscreen() {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (this.ui) this.ui.container.requestFullscreen().catch(() => {});
    }

    onKey(e) {
      const tg = e.target;
      if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const handled = () => { e.preventDefault(); e.stopPropagation(); };
      if (this.mode === 'rewind') {
        if (e.key === 'ArrowLeft') { handled(); this.skip(-10); }
        else if (e.key === 'ArrowRight') { handled(); this.skip(10); }
        else if (e.key === ' ' || e.key === 'k') { handled(); const v = this.rv.video; v.paused ? v.play().catch(() => {}) : v.pause(); }
        else if (e.key === 'm') { handled(); this.rv.video.muted = !this.rv.video.muted; }
        else if (e.key === 'l' || e.key === 'End') { handled(); this.goLive(); }
      } else if (e.key === 'ArrowLeft' && this.ui && this.source() && this.ui.container.matches(':hover')) {
        handled();
        this.seekTo(Math.min(this.availTime(), this.liveTime() - this.margin()) - 10);
      }
    }

    destroy() {
      this.dead = true;
      this.timers.forEach(clearInterval);
      document.removeEventListener('keydown', this.onKey, true);
      this.detachUi();
      this.chat.hide();
      if (this.buffer) this.buffer.destroy();
      this.buffer = null;
      if (this.chatRec) this.chatRec.destroy();
      this.chatRec = null;
      this.dropUnlisted();
    }
  }

  // ---------- SPA navigation ----------
  let session = null;
  let lastPath = null;
  function route() {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    const login = channelFromUrl();
    if (session && session.login === login) return;
    if (session) session.destroy();
    session = login ? new Session(login) : null;
  }
  route();
  setInterval(route, 500);
})();
