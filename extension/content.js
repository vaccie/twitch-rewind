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
    deletedUser: '(utente eliminato)', noVods: 'Rewind non disponibile: lo streamer non salva i VOD',
    subOnly: 'Rewind non disponibile: VOD riservato agli abbonati', loading: 'Caricamento rewind…',
    behind: 'dalla diretta', play: 'Play/Pausa (spazio)', back: 'Indietro 10s (←)', fwd: 'Avanti 10s (→)',
    mute: 'Muto (M)', chatTitle: 'Scegli quale chat vedere mentre riavvolgi', speed: 'Velocità', quality: 'Qualità',
    goLive: '● TORNA LIVE', goLiveTitle: 'Torna alla diretta (L)', fullscreen: 'Schermo intero', source: 'Sorgente',
  } : {
    vodChat: 'VOD chat', liveChatBtn: 'Live chat ↗', liveChatTitle: 'Show the live chat',
    chatFoot: 'You are watching the chat from that moment. Switch to the live chat to type.',
    deletedUser: '(deleted user)', noVods: 'Rewind unavailable: this channel does not save VODs',
    subOnly: 'Rewind unavailable: VODs are for subscribers only', loading: 'Loading rewind…',
    behind: 'behind live', play: 'Play/Pause (space)', back: 'Back 10s (←)', fwd: 'Forward 10s (→)',
    mute: 'Mute (M)', chatTitle: 'Choose which chat to show while rewinding', speed: 'Speed', quality: 'Quality',
    goLive: '● BACK TO LIVE', goLiveTitle: 'Back to live (L)', fullscreen: 'Fullscreen', source: 'Source',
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
        <div class="trw-unavail"></div>
        <div class="trw-progress"></div>
        <div class="trw-knob"></div>
      </div>
      <div class="trw-tip"><div class="trw-thumb"></div><span></span></div>`;
    const track = root.querySelector('.trw-track');
    const prog = root.querySelector('.trw-progress');
    const knob = root.querySelector('.trw-knob');
    const unavail = root.querySelector('.trw-unavail');
    const tip = root.querySelector('.trw-tip');
    const tipText = tip.querySelector('span');
    const thumb = tip.querySelector('.trw-thumb');
    const cur = root.querySelector('.trw-cur');
    const tot = root.querySelector('.trw-tot');
    let dragging = false;

    const timeAt = (clientX) => {
      const r = track.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      return { f, t: f * getState().max };
    };
    const showTip = (clientX) => {
      const { f, t } = timeAt(clientX);
      const st = getState();
      tipText.textContent = st.max - t < LIVE_MARGIN ? 'LIVE' : fmt(t);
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
        const { pos, max, avail } = getState();
        const f = max > 0 ? Math.min(1, pos / max) : 1;
        prog.style.width = knob.style.left = f * 100 + '%';
        const a = max > 0 ? Math.min(1, avail / max) : 1;
        unavail.style.left = a * 100 + '%';
        unavail.style.width = (1 - a) * 100 + '%';
        if (cur) cur.textContent = fmt(pos);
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
          <span>${T.vodChat} <b class="trw-chat-time"></b></span>
          <button class="trw-chat-live" title="${T.liveChatTitle}">${T.liveChatBtn}</button>
        </div>
        <div class="trw-chat-list"></div>
        <div class="trw-chat-foot">${T.chatFoot}</div>`;
      this.list = this.panel.querySelector('.trw-chat-list');
      this.timeEl = this.panel.querySelector('.trw-chat-time');
      this.panel.querySelector('.trw-chat-live').addEventListener('click', () => this.s.setChatMode('live'));
      host.appendChild(this.panel);
      this.reset();
      return true;
    }
    hide() { if (this.panel) this.panel.remove(); this.panel = null; }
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
      this.lastT = t;
      if (!this.loading && this.fetchedUntil < t + 20) this.fetchFrom(this.fetchedUntil + 1);
      const atBottom = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 40;
      let added = false;
      while (this.queue.length && this.queue[0].contentOffsetSeconds <= t) {
        this.list.appendChild(this.render(this.queue.shift()));
        added = true;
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
      const prevVod = this.info && this.info.vod && this.info.vod.id;
      this.info = info;
      this.infoAt = Date.now();
      const vodId = info.vod && info.vod.id;
      if (vodId !== prevVod) {
        this.playlist = null;
        this.storyboard = new Storyboard(info.vod && info.vod.previews);
        if (this.mode === 'rewind') this.goLive();
        if (vodId) this.playlist = (await vodPlaylist(vodId)) || false;
      }
      if (this.storyboard) this.storyboard.refresh();
    }

    // Seconds since the VOD started = the live point on the VOD timeline.
    liveTime() { return this.info && this.info.vod ? (Date.now() - this.info.vod.start) / 1000 : 0; }
    // How far the recorded VOD reaches (it trails the live edge by a bit).
    availTime() {
      if (this.rv && this.rv.video && isFinite(this.rv.video.duration)) return this.rv.video.duration;
      return Math.max(0, this.liveTime() - 45);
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
      if (!this.ui || this.ui.container !== p.container || !this.ui.bar.el.isConnected) this.attachUi(p);
      this.ui.video = p.video;
      this.ui.bar.update();
      this.updateDisabled();
      if (this.mode === 'rewind') this.tickRewind();
    }

    updateDisabled() {
      const root = this.ui.root;
      let msg = '';
      if (!this.info.vod) msg = T.noVods;
      else if (this.playlist === false) msg = T.subOnly;
      else if (this.playlist === null) msg = T.loading;
      root.classList.toggle('trw-disabled', !!msg);
      root.dataset.msg = msg;
    }

    attachUi(p) {
      this.detachUi();
      const { container } = p;
      if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
      const root = $el('div', 'trw-livebar');
      const bar = createSeekBar({
        storyboard: { frame: (t) => this.storyboard && this.storyboard.frame(t) },
        showLabels: true,
        getState: () => ({ pos: this.liveTime(), max: this.liveTime(), avail: this.availTime() }),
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
      if (!this.info || !this.info.vod || !this.playlist) return;
      const live = this.liveTime();
      if (live - t < LIVE_MARGIN) { if (this.mode === 'rewind') this.goLive(); return; }
      const avail = this.availTime();
      t = Math.max(0, Math.min(t, avail - 8));
      if (this.mode === 'rewind') { this.rv.video.currentTime = t; return; }
      this.enterRewind(t);
    }

    // ---------- rewind mode ----------
    enterRewind(t) {
      if (!this.ui || !window.Hls || !Hls.isSupported()) return;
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
        getState: () => ({ pos: video.currentTime || t, max: this.liveTime(), avail: this.availTime() }),
        onSeek: (x) => this.seekTo(x),
      });
      $('.trw-barslot').appendChild(bar.el);

      const vol = store.get('volume', twitchVideo.volume || 0.5);
      video.volume = vol;
      video.muted = prevMuted && store.get('muted', false);
      $('.trw-vol').value = vol;

      const hls = new Hls({ enableWorker: false, startPosition: t, maxBufferLength: 30, backBufferLength: 90 });
      hls.loadSource(this.playlist);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const sel = $('.trw-quality');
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
      this.rv = { ov, video, hls, bar, prevMuted, twitchVideo };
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
      rv.bar.update();
      const cur = rv.video.currentTime;
      const behind = this.liveTime() - cur;
      rv.ov.querySelector('.trw-behind').textContent = '−' + fmtShort(behind);
      rv.ov.querySelector('.trw-time').textContent = `${fmt(cur)} / ${fmt(this.liveTime())}`;
      if (this.chatMode === 'vod') this.chat.tick(cur);
    }

    skip(d) {
      if (this.mode !== 'rewind') return;
      this.seekTo(this.rv.video.currentTime + d);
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
      } else if (e.key === 'ArrowLeft' && this.ui && this.playlist && this.ui.container.matches(':hover')) {
        handled();
        this.seekTo(this.availTime() - 10);
      }
    }

    destroy() {
      this.dead = true;
      this.timers.forEach(clearInterval);
      document.removeEventListener('keydown', this.onKey, true);
      this.detachUi();
      this.chat.hide();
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
