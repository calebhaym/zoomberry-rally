// All sound is synthesised here: engines, effects and an original looping tune per track.

const Sound = {
  ctx: null, muted: false, engines: [], song: null,
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const c = this.ctx = new AC(); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : .8;
      const comp = c.createDynamicsCompressor(); this.out.connect(comp); comp.connect(c.destination);
      this.fx = c.createGain(); this.fx.gain.value = .5; this.fx.connect(this.out); this.mus = c.createGain(); this.mus.gain.value = .16; this.mus.connect(this.out);
      const n = this.noiseBuf = c.createBuffer(1, c.sampleRate * .6, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      c.resume(); setInterval(() => this.sched(), 60);
    } catch (e) { this.ctx = null; }
  },
  mute(m) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : .8, this.ctx.currentTime, .03); },
  tone(f0, f1, t, type = 'square', v = .3, at = 0, bus) {
    if (!this.ctx) return; const c = this.ctx, w = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, w); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), w + t);
    g.gain.setValueAtTime(v, w); g.gain.exponentialRampToValueAtTime(.001, w + t); o.connect(g); g.connect(bus || this.fx); o.start(w); o.stop(w + t + .02);
  },
  noise(t, f, v = .3, at = 0, q = 1, bus, type = 'bandpass') {
    if (!this.ctx) return; const c = this.ctx, w = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; b.type = type; b.frequency.value = f; b.Q.value = q;
    g.gain.setValueAtTime(v, w); g.gain.exponentialRampToValueAtTime(.001, w + t); s.connect(b); b.connect(g); g.connect(bus || this.fx); s.start(w); s.stop(w + t + .02);
  },
  play(n, v) {
    const T = (...a) => this.tone(...a), N = (...a) => this.noise(...a);
    ({
      count: () => T(v ? 392 : 784, v ? 392 : 784, v ? .25 : .7, 'square', .3), boost: () => { N(.5, 900, .5); T(180, 720, .4, 'sawtooth', .2); }, hop: () => T(260, 420, .1, 'triangle', .3),
      tier: () => T(500 + v * 180, 700 + v * 260, .13, 'square', .14), land: () => N(.16, 220, .6), wall: () => { N(.14, 420, .5); T(130, 60, .14, 'square', .25); }, bump: () => T(170, 90, .1, 'square', .16),
      parcel: () => [0, 1, 2].forEach(i => T(520 + i * 170, 560 + i * 170, .09, 'square', .15, i * .05)), got: () => { T(880, 880, .08, 'square', .16); T(1318, 1318, .16, 'square', .16, .08); },
      berry: () => { T(990, 990, .05, 'triangle', .28); T(1485, 1485, .11, 'triangle', .28, .05); }, hit: () => { T(620, 90, .7, 'sawtooth', .26); N(.25, 700, .4); }, pop: () => { T(900, 1900, .09, 'sine', .4); N(.08, 3000, .3); },
      use: () => v === 'horn' ? [0, .03].forEach(d => { T(233, 220, .7, 'sawtooth', .35, d); T(294, 277, .7, 'sawtooth', .3, d); }) : v === 'buzz' ? T(210, 260, .5, 'sawtooth', .22) : v === 'kite' ? N(.6, 1500, .5) : v.startsWith('fizz') ? N(.3, 4200, .35) : T(300, 640, .16, 'sine', .4),
      trick: () => { T(660, 1320, .15, 'triangle', .3); T(990, 1980, .18, 'triangle', .22, .08); }, lap: () => [0, 4, 7].forEach((s, i) => T(523 * 2 ** (s / 12), 523 * 2 ** (s / 12), .12, 'square', .18, i * .09)),
      finish: () => [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => T(523 * 2 ** (s / 12), 523 * 2 ** (s / 12), i > 5 ? .6 : .14, 'square', .2, i * .11)), click: () => T(620, 760, .06, 'triangle', .25)
    }[n] || (() => {}))();
  },
  engine(n) { // one engine voice per player
    this.engines.forEach(e => { try { e.o.stop(); e.o2.stop(); } catch (x) {} }); this.engines = []; if (!this.ctx) return; const c = this.ctx;
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0; o.connect(f); o2.connect(f); f.connect(g); g.connect(this.fx); o.start(); o2.start(); this.engines.push({ o, o2, f, g }); }
  },
  rev(i, spd, gas, drift) {
    const e = this.engines[i]; if (!e) return; const t = this.ctx.currentTime, r = Math.min(1.5, Math.abs(spd) / 45), gear = (r * 3.4) % 1 * .35, f = 48 + r * 78 + gear * 34;
    e.o.frequency.setTargetAtTime(f, t, .05); e.o2.frequency.setTargetAtTime(f * (drift ? 1.51 : 1.005), t, .05); e.f.frequency.setTargetAtTime(260 + r * 760, t, .06); e.g.gain.setTargetAtTime(gas ? .12 : .06, t, .08);
  },
  hush() { for (const e of this.engines) e.g.gain.setTargetAtTime(0, this.ctx.currentTime, .05); },
  music(m, fast) { if (!m) { this.song = null; return; } this.song = { m, step: 0, next: 0, k: fast ? 1.18 : 1 }; },
  sched() {
    const S = this.song; if (!S || !this.ctx || this.ctx.state !== 'running') return; const c = this.ctx, m = S.m, len = 60 / m.bpm / 4 / S.k; if (S.next < c.currentTime) S.next = c.currentTime + .05;
    const hz = deg => { const n = m.scale.length, o = Math.floor(deg / n); return 440 * 2 ** ((m.root + m.scale[((deg % n) + n) % n] + o * 12 - 69) / 12); };
    while (S.next < c.currentTime + .2) {
      const at = S.next - c.currentTime, st = S.step, bar = Math.floor(st / 16), ch = m.chords[bar % m.chords.length], i = st % 16, part = Math.floor(bar / 4) % 3, B = this.mus;
      if (i % 4 === 0 || i % 8 === 6) this.tone(hz(ch - 14 + (i % 8 === 6 ? 4 : 0)), hz(ch - 14 + (i % 8 === 6 ? 4 : 0)), len * 2.4, 'triangle', .9, at, B);
      if (i % 2 === 1 || part === 2) this.tone(hz(ch + [0, 2, 4, 2][(i >> 1) % 4]), hz(ch + [0, 2, 4, 2][(i >> 1) % 4]), len * 1.3, 'square', .14, at, B);
      const d = m.lead[st % 32]; if (d >= 0 && part !== 2) { const f = hz(d + (part ? ch % 3 : 0) + 7); this.tone(f, f, len * 2.6, m.wave, .26, at, B); }
      if (i % 8 === 0) this.tone(140, 45, .13, 'sine', 1.1, at, B); if (i % 8 === 4) this.noise(.12, 1900, .7, at, .7, B); if (i % 2 === 0) this.noise(.035, 8000, .3, at, 1, B, 'highpass');
      S.step++; S.next += len;
    }
  }
};
