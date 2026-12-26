// Connects players' devices directly to each other. One player hosts and everyone else links to them.
// The free PeerJS service only introduces the devices; race data never passes through it.

const Net = {
  LIB: ['https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js', 'sha512-XEKeWX+mI3Ov+tg2evDlVQFzVOIp4T8J3cNcCEPaEUGpxJV3eZaN8rHuvnFPvQpGJBHPmrozJDMpm2xcDvtmyQ=='],
  ICE: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] },
  PREFIX: 'zoomberry-rally-', SILENCE: 9000, GIVE_UP: 180000,
  peer: null, links: [], role: null, run: 0, on: {},
  now() { return performance.now(); },

  lib() {
    if (window.Peer) return Promise.resolve();
    return this.loading || (this.loading = new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = this.LIB[0]; s.integrity = this.LIB[1]; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = () => { this.loading = null; s.remove(); no(new Error('lib')); }; document.head.append(s);
    }));
  },

  /* on: { ready(), link(link), msg(link, message), gone(link, saidBye), status(word) }
     status words: busy, offline, unsupported, finding, blocked, lost, gaveup */
  async host(code, on) {
    this.close(); this.role = 'host'; this.on = on; const run = this.run;
    try { await this.lib(); } catch (e) { if (run === this.run) on.status('offline'); return; }
    if (run !== this.run) return;
    const p = this.peer = new Peer(this.PREFIX + code_(code), { config: this.ICE, debug: 0 }); let opened = false;
    p.on('open', () => { if (run !== this.run) return; opened = true; on.ready(); });
    p.on('connection', c => { if (run === this.run) this.adopt(c, run); });
    p.on('disconnected', () => { if (run === this.run) setTimeout(() => this.revive(run), 1500); });
    p.on('error', e => {
      if (run !== this.run) return;
      if (e.type === 'browser-incompatible') on.status('unsupported'); else if (e.type === 'unavailable-id' && !opened) on.status('busy'); else if (!opened) on.status('offline');
    });
    this.beat(run);
  },
  revive(run) { const p = this.peer; if (run === this.run && p && !p.destroyed && p.disconnected) try { p.reconnect(); } catch (e) {} },

  async join(code, on) {
    this.close(); this.role = 'guest'; this.on = on; this.code = code; const run = this.run; this.since = Date.now(); this.beat(run); this.attempt(run, 0);
  },
  async attempt(run, tries) {
    if (run !== this.run || this.links.length) return;
    if (Date.now() - this.since > this.GIVE_UP) { this.on.status('gaveup'); return; }
    let over = false, conn = null, timer = 0;
    const again = word => { if (over || run !== this.run) return; over = true; clearTimeout(timer); if (conn) try { conn.close(); } catch (e) {} this.on.status(word); setTimeout(() => this.attempt(run, tries + 1), Math.min(5000, 1500 + tries * 700)); };
    try { await this.lib(); } catch (e) { again('offline'); return; }
    if (run !== this.run) return;
    if (this.peer) this.peer.destroy();
    const p = this.peer = new Peer({ config: this.ICE, debug: 0 });
    timer = setTimeout(() => again(!conn ? 'offline' : conn.peerConnection && conn.peerConnection.remoteDescription ? 'blocked' : 'finding'), 14000);
    p.on('error', e => { if (run !== this.run) return; if (e.type === 'browser-incompatible') { over = true; clearTimeout(timer); this.on.status('unsupported'); } else again(e.type === 'peer-unavailable' ? 'finding' : conn ? 'blocked' : 'offline'); });
    p.on('open', () => { if (over || run !== this.run || conn) return; conn = p.connect(this.PREFIX + code_(this.code), { reliable: true, serialization: 'raw' }); this.adopt(conn, run, () => { over = true; clearTimeout(timer); }); });
  },

  adopt(conn, run, opened) {
    const link = { conn, last: this.now(), rtts: [], offset: 0, rtt: 0, open: false, fast: null };
    link.send = m => { if (link.open && conn.open) try { conn.send(JSON.stringify(m)); } catch (e) {} };
    // Kart positions go down a second channel that skips lost packets instead of waiting for them.
    link.quick = m => { const f = link.fast; if (f && f.readyState === 'open') { if (f.bufferedAmount < 60000) try { f.send(JSON.stringify(m)); } catch (e) {} } else link.send(m); };
    link.drop = () => this.lose(link, false);
    const hear = raw => {
      if (!link.open || typeof raw !== 'string' || raw.length > 20000) return; link.last = this.now(); let m; try { m = JSON.parse(raw); } catch (e) { return; } if (!m || typeof m !== 'object') return;
      if (m.t === 'ping') link.send({ t: 'pong', c: m.c, h: this.now() });
      else if (m.t === 'pong') this.clock(link, +m.c, +m.h);
      else if (m.t === 'bye') this.lose(link, true);
      else try { this.on.msg(link, m); } catch (e) { console.error('Bad message', m.t, e); }
    };
    conn.on('open', () => {
      if (run !== this.run) { conn.close(); return; }
      link.open = true; link.last = this.now(); this.links.push(link);
      try { const f = link.fast = conn.peerConnection.createDataChannel('karts', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 }); f.onmessage = e => hear(e.data); } catch (e) {}
      if (opened) opened(); link.send({ t: 'ping', c: this.now() }); this.on.link(link);
    });
    conn.on('data', hear); conn.on('close', () => this.lose(link, false)); conn.on('error', () => {});
  },
  clock(link, c, h) { // works out how far the other device's clock is from ours, trusting the quickest replies
    const n = this.now(), rtt = n - c; if (!(rtt >= 0 && rtt < 20000) || !Number.isFinite(h)) return;
    link.rtts.push([rtt, h + rtt / 2 - n]); if (link.rtts.length > 12) link.rtts.shift(); const b = link.rtts.reduce((a, b) => b[0] < a[0] ? b : a); link.rtt = b[0]; link.offset = b[1];
  },
  lose(link, bye) {
    if (!link.open) return; link.open = false; this.links = this.links.filter(l => l !== link); try { link.conn.close(); } catch (e) {}
    const run = this.run; this.on.gone(link, bye);
    if (run === this.run && this.role === 'guest' && !bye) { this.since = Date.now(); this.on.status('lost'); setTimeout(() => this.attempt(run, 0), 600); }
  },
  beat(run) {
    let was = this.now(); clearInterval(this.pulse);
    this.pulse = setInterval(() => {
      if (run !== this.run) return; const n = this.now(), slept = n - was > 5000; was = n;
      for (const l of this.links.slice()) { if (slept) l.last = n; if (n - l.last > this.SILENCE) this.lose(l, false); else l.send({ t: 'ping', c: n }); }
    }, 1000);
  },
  // Phones cut the introduction service off while you're in another app, so reconnect to it on return.
  wake(away) { if (this.role === 'host' && this.peer && !this.peer.destroyed && away > 3000) { if (this.peer.disconnected) this.revive(this.run); else if (this.peer.open) try { this.peer.disconnect(); } catch (e) {} } },
  all(m, but) { for (const l of this.links) if (l !== but) l.send(m); },
  close() { this.run++; clearInterval(this.pulse); const p = this.peer, L = this.links; this.peer = null; this.links = []; this.role = null; for (const l of L) { l.send({ t: 'bye' }); l.open = false; } if (p) setTimeout(() => p.destroy(), L.length ? 250 : 0); }
};
const code_ = c => String(c).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
addEventListener('pagehide', () => { if (Net.role) { for (const l of Net.links) l.send({ t: 'bye' }); if (Net.peer) Net.peer.destroy(); } });
