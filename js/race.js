// One race: karts, driving physics, rivals, items, particles and cameras.

const GRAV = 30, HIT_INVULN = 2.2;
const TIERS = [[.75, 0x5ff0c8, .7], [1.75, 0xffd23f, 1.25], [3, 0xff3d9a, 1.9]]; // [charge needed, spark colour, boost seconds]

class Particles {
  constructor(scene, n = 420) {
    this.n = n; this.i = 0; this.p = new Float32Array(n * 3).fill(-999); this.c = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.t = new Float32Array(n); this.g = new Float32Array(n);
    const b = this.b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); b.setAttribute('color', new THREE.BufferAttribute(this.c, 3));
    this.o = new THREE.Points(b, new THREE.PointsMaterial({ size: .36, vertexColors: true })); this.o.frustumCulled = false; scene.add(this.o); this.k = new THREE.Color();
  }
  add(x, y, z, vx, vy, vz, col, life = .5, grav = 14) {
    const i = this.i = (this.i + 1) % this.n, j = i * 3; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz;
    this.k.set(col); this.c[j] = this.k.r; this.c[j + 1] = this.k.g; this.c[j + 2] = this.k.b; this.t[i] = life; this.g[i] = grav;
  }
  burst(x, y, z, col, n = 16, sp = 9) { for (let i = 0; i < n; i++) this.add(x, y + .5, z, (Math.random() - .5) * sp * 2, Math.random() * sp, (Math.random() - .5) * sp * 2, Array.isArray(col) ? col[i % col.length] : col, .5 + Math.random() * .4); }
  step(dt) {
    for (let i = 0; i < this.n; i++) if (this.t[i] > 0) { const j = i * 3; if ((this.t[i] -= dt) <= 0) { this.p[j + 1] = -999; continue; } this.v[j + 1] -= this.g[i] * dt; this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt; }
    this.b.attributes.position.needsUpdate = this.b.attributes.color.needsUpdate = true;
  }
}

class Race {
  // opts: {track, players:[racerId], speed, mode:'race'|'trial'|'demo', grid:[racerId], quality, ghost, onEvent, net}
  // net, for online races: {host:bool, names:{racerId: player name}, send(event, kart index, details)}
  constructor(o) {
    this.o = o; this.mode = o.mode; this.speed = SPEEDS.find(s => s.id === o.speed) || SPEEDS[1];
    this.scene = new THREE.Scene(); const def = this.def = TRACKS.find(t => t.id === o.track);
    this.scene.fog = new THREE.Fog(def.fog[0], def.fog[1], def.fog[2]); this.scene.background = new THREE.Color(def.fog[0]);
    this.track = new Track(def, o.quality); this.scene.add(this.track.group);
    this.scene.add(new THREE.HemisphereLight(def.hemi[0], def.hemi[1], def.hemi[2]));
    const sun = this.sun = new THREE.DirectionalLight(def.sun, def.sunI); sun.position.set(60, 90, 50); this.scene.add(sun, sun.target);
    if (o.quality.shadows) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = c.bottom = -60; c.right = c.top = 60; c.near = 10; c.far = 260; sun.shadow.bias = -.0012; }
    this.fx = new Particles(this.scene); this.t = 0; this.clock = 0; this.count = this.mode === 'demo' ? 0 : 4.2; this.state = this.mode === 'demo' ? 'go' : 'count';
    this.things = []; this.tmp = {}; this.finished = 0; this.L = this.track.L;
    this.mats = [];
    const ids = o.grid; this.karts = ids.map((id, i) => this.makeRacer(RACERS.find(r => r.id === id), i, ids.length));
    this.players = o.players.map((id, i) => { const k = this.karts.find(k => k.r.id === id && k.player < 0); k.player = i; return k; });
    this.net = o.net || null; this.humans = this.players.slice(); if (this.net) this.joinUp();
    if (this.mode === 'demo') this.karts.forEach((k, i) => { k.prog = this.L * .1 - i * 7; const p = this.track.at(k.prog, (i % 3 - 1) * 4, {}); this.place(k, p); k.spd = 30; });
    this.makePickups();
    if (def.snow) { const n = 700, p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = Math.random() * 80; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: .32 })); this.snow.frustumCulled = false; this.scene.add(this.snow); }
    this.cams = (this.mode === 'demo' ? [null] : this.players).map(() => ({ cam: new THREE.PerspectiveCamera(66, 1, .3, 1400), yaw: null, y: 0, fov: 66, shake: 0 }));
    if (this.mode === 'trial') this.setupGhost(o.ghost);
    this.rank();
  }
  emit(type, k, v) { this.o.onEvent && this.o.onEvent(type, k, v); }

  makeRacer(r, i, n) {
    const m = makeKart(r); this.scene.add(m.root);
    const sh = new THREE.Mesh(this.shGeo || (this.shGeo = new THREE.PlaneGeometry(3.6, 4.6)), this.shMat || (this.shMat = shadowMat())); sh.rotation.order = 'YXZ'; this.scene.add(sh);
    const bub = new THREE.Mesh(this.bubGeo || (this.bubGeo = new THREE.SphereGeometry(2.3, 18, 12)), this.bubMat || (this.bubMat = new THREE.MeshPhongMaterial({ color: 0x7bdff2, transparent: true, opacity: .34, shininess: 120, specular: 0xffffff, depthWrite: false }))); bub.position.y = 1.1; bub.visible = false; m.root.add(bub);
    const kite = new THREE.Mesh(PICK.kite, LIT); kite.position.set(0, 4.6, 4.4); kite.visible = false; m.root.add(kite);
    const k = { r, i, m, sh, bub, kite, player: -1, x: 0, y: 0, z: 0, vy: 0, hdg: 0, dir: 0, spd: 0, st: 0, ground: 0, air: false, airT: 0, idx: 0, s: 0, d: 0, prog: 0, lap: 1, rank: i + 1,
      drift: 0, charge: 0, tier: 0, boost: 0, boostPow: 1, spin: 0, inv: 0, kx: 0, kz: 0, berries: 0, item: null, uses: 0, roll: 0, shield: 0, kiteT: 0, trick: 0, done: false, time: 0, lapT: 0, laps: [], best: 0,
      ai: { lane: (i % 5 - 2) * 1.7, wob: Math.random() * 9, wait: 3, d: 0, skill: 1 - i * .008, stuck: 0 }, gasT: -1, padCd: 0, wrong: 0, pitch: 0, inp: { steer: 0, gas: 0, brake: 0, drift: 0, item: 0 } };
    const row = this.mode === 'trial' ? 0 : i; k.prog = -(7 + row * 5.2); const p = this.track.at(k.prog, this.mode === 'trial' ? 0 : row % 2 ? 3.6 : -3.6, {}); this.place(k, p);
    return k;
  }
  place(k, p) { k.x = p.x; k.y = k.ground = p.y; k.z = p.z; k.hdg = k.dir = k.th = p.th; k.idx = this.track.idx(k.prog); const l = this.track.locate(k.x, k.z, k.idx); k.s = l.s; k.d = l.d; k.idx = l.i; }

  makePickups() {
    const T = this.track; this.parcels = []; this.berries = [];
    if (this.mode === 'trial') return;
    for (const f of this.def.parcels) for (let i = 0; i < 5; i++) { const s = f * T.L, d = (i - 2) * T.hw * .37, p = T.at(s, d, {}), m = new THREE.Mesh(PICK.parcel, LIT); m.position.set(p.x, p.y + 1.6, p.z); this.scene.add(m); this.parcels.push({ s, d, x: p.x, y: p.y, z: p.z, m, off: 0 }); }
    for (const f of this.def.berries) for (let i = 0; i < 6; i++) { const s = f * T.L + i * 5, d = Math.sin(f * 40 + i * .45) * T.hw * .55, p = T.at(s, d, {}); this.berries.push({ s, x: p.x, y: p.y + .8, z: p.z, off: 0 }); }
    this.bm = new THREE.InstancedMesh(PICK.berry, LIT, this.berries.length); this.bm.frustumCulled = false; this.scene.add(this.bm); this.dm = new THREE.Object3D();
  }

  /* ---------- main step ---------- */
  update(dt) {
    this.clock += dt;
    if (this.state === 'count') {
      const a = Math.ceil(this.count); this.count -= dt; const b = Math.ceil(this.count);
      if (b !== a && b <= 3) this.emit('count', null, Math.max(0, b));
      for (const k of this.players) k.gasT = k.inp.gas || k.inp.drift ? (k.gasT < 0 ? this.count : k.gasT) : -1;
      if (this.count <= 0) { this.state = 'go'; for (const k of this.karts) { if (k.net) continue; const good = k.player >= 0 ? k.gasT > 0 && k.gasT < .95 : Math.random() < .35; if (good) this.boost(k, .9); } }
    } else this.t += dt;
    for (const k of this.karts) { if (k.net) { this.follow(k, dt); continue; } if (k.player < 0 || k.done || this.mode === 'demo') this.think(k, dt); this.drive(k, dt); }
    this.bump(); this.pickups(dt); this.moveThings(dt); this.rank(); this.fx.step(dt); this.track.animate(this.clock);
    for (const k of this.karts) this.pose(k, dt);
    if (this.mode === 'trial') this.stepGhost(dt);
  }

  rank() {
    const o = this.order = this.karts.slice().sort((a, b) => (a.done && b.done) ? a.time - b.time : a.done ? -1 : b.done ? 1 : b.prog - a.prog);
    o.forEach((k, i) => k.rank = i + 1);
  }
  boost(k, t, pow = 1) { k.boost = Math.max(k.boost, t); k.boostPow = pow; k.spd = Math.max(k.spd, this.top(k) * .8); this.emit('boost', k); }
  top(k) { return (39 + k.r.spd * .75 + k.berries * .22) * this.speed.k; }

  drive(k, dt) {
    const T = this.track, go = this.state === 'go', I = k.inp; let l;
    k.inv = Math.max(0, k.inv - dt); k.shield = Math.max(0, k.shield - dt); k.boost = Math.max(0, k.boost - dt); k.kiteT = Math.max(0, k.kiteT - dt); k.padCd -= dt;
    if (k.roll > 0 && (k.roll -= dt) <= 0) { k.roll = 0; k.item = this.pick(k); k.uses = k.item === 'fizz3' ? 3 : 1; k.ai.wait = 1 + Math.random() * 4; this.emit('got', k); }
    if (I.item) { I.item = 0; if (k.item && go && !k.spin && !k.done) this.use(k); }
    const spinning = k.spin > 0; if (spinning) k.spin = Math.max(0, k.spin - dt);
    k.st = damp(k.st, spinning ? 0 : clamp(I.steer, -1, 1), 11, dt);

    const off = Math.abs(k.d) > T.hw + .8, ice = !k.air && T.onIce(k.s, k.d);
    let max = this.top(k); if (k.player < 0 || k.done) max *= k.ai.pace || 1;
    if (k.kiteT) max *= 1.5; else if (k.boost) max *= 1.34 * k.boostPow; else if (off && !k.air) max *= .58;
    if (go) {
      const acc = (13 + k.r.acc * 2.4) * this.speed.k;
      if (spinning) k.spd = damp(k.spd, 5, 3, dt);
      else if (I.brake && !I.gas) k.spd = k.spd > 1 ? k.spd - 48 * dt : Math.max(-11, k.spd - 18 * dt);
      else if (I.gas || k.boost || k.kiteT) { if (k.spd < max) k.spd = Math.min(max, k.spd + (k.boost || k.kiteT ? 75 : acc * (1.25 - k.spd / max)) * dt); }
      else k.spd = damp(k.spd, 0, .9, dt);
      if (k.spd > max) k.spd = damp(k.spd, max, off ? 3.4 : 2, dt);
    }

    /* drifting: hop in, hold to charge, release for a boost */
    if (I.drift && !k.driftHeld) {
      if (k.air && k.airT > .12 && !k.trick && k.y - k.ground > .5) { k.trick = 1; k.trickSpin = 0; this.emit('trick', k); }
      else if (!k.air && go && !spinning && k.spd > 16) { k.vy = 5.2; k.air = true; k.hop = true; k.airT = 0; this.emit('hop', k); }
    }
    k.driftHeld = !!I.drift;
    if (I.drift && !k.drift && !k.air && !spinning && k.spd > 18 && Math.abs(k.st) > .3) { k.drift = Math.sign(k.st); k.charge = 0; k.tier = 0; }
    if (k.drift) {
      if (spinning || k.spd < 13) { k.drift = 0; k.charge = k.tier = 0; }
      else if (!I.drift) { if (k.tier) this.boost(k, TIERS[k.tier - 1][2]); k.drift = 0; k.charge = k.tier = 0; }
      else { k.charge += dt * (.75 + .45 * k.st * k.drift); const n = TIERS.filter(t => k.charge >= t[0]).length; if (n > k.tier) { k.tier = n; this.emit('tier', k, n); } }
    }
    const base = (1.42 + k.r.han * .075) * clamp(k.spd / 11, -1, 1) * (.82 + .18 * this.speed.k);
    let turn = k.drift ? k.drift * (.92 + .62 * k.st * k.drift) * base : k.st * base;
    if (k.air) turn *= .55;
    if (go && !spinning) k.hdg -= turn * dt; // steering right lowers the heading angle
    if (k.kiteT) { this.track.at(k.s + 13, k.d * .7, this.tmp); k.hdg += angDiff(Math.atan2(this.tmp.x - k.x, this.tmp.z - k.z), k.hdg) * Math.min(1, 9 * dt); }
    const grip = k.kiteT ? 20 : k.air ? 1.2 : ice ? 2.1 : k.drift ? 4.6 : 10;
    const veer = angDiff(k.hdg, k.dir) * (1 - Math.exp(-grip * dt)); k.dir += veer; k.w = damp(k.w || 0, veer / dt, 12, dt);
    k.x += (Math.sin(k.dir) * k.spd + k.kx) * dt; k.z += (Math.cos(k.dir) * k.spd + k.kz) * dt;
    const kd = Math.exp(-5 * dt); k.kx *= kd; k.kz *= kd;

    /* fences */
    l = T.locate(k.x, k.z, k.idx); const lim = T.lim - .9;
    if (Math.abs(l.d) > lim) {
      const s = Math.sign(l.d), over = Math.abs(l.d) - lim, rx = -l.tz, rz = l.tx; k.x -= rx * over * s; k.z -= rz * over * s;
      const into = (Math.sin(k.dir) * rx + Math.cos(k.dir) * rz) * s;
      if (into > 0 && k.spd > 0) {
        if (into > .25) { k.spd *= 1 - into * .55; k.kx = -rx * s * 9 * into; k.kz = -rz * s * 9 * into; this.emit('wall', k, into); if (into > .5) k.drift = 0; } else k.spd *= 1 - .7 * dt;
        const along = Math.cos(k.dir - l.th) >= 0 ? l.th : l.th + Math.PI; k.dir += angDiff(along, k.dir) * .7; k.hdg += angDiff(along, k.hdg) * (into > .25 ? .45 : .1);
      }
      l = T.locate(k.x, k.z, l.i);
    }
    let ds = l.s - k.s; if (ds > T.L / 2) ds -= T.L; if (ds < -T.L / 2) ds += T.L;
    k.prog += ds; k.s = l.s; k.d = l.d; k.idx = l.i; k.th = l.th;
    k.wrong = go && k.spd > 8 && Math.cos(k.dir - l.th) < -.3 ? k.wrong + dt : 0;

    /* height, hops and jumps */
    const gy = l.y, was = k.ground; k.ground = gy;
    if (!k.air) {
      if (k.y - gy > .5) { k.air = true; k.airT = 0; k.hop = false; k.vy = clamp(k.gvy || 0, 0, 14); } // drove off a ramp
      else { k.gvy = (gy - was) / dt; k.y = gy; k.vy = 0; }
    }
    if (k.air) {
      k.airT += dt; k.vy -= GRAV * dt; k.y += k.vy * dt;
      if (k.y <= gy) { k.y = gy; k.air = false; k.gvy = 0; if (!k.hop && k.airT > .3) { this.emit('land', k); for (let i = 0; i < 8; i++) this.fx.add(k.x, k.y + .2, k.z, (Math.random() - .5) * 9, 3, (Math.random() - .5) * 9, 0xffffff, .3); } if (k.trick) { this.boost(k, .9); k.trick = 0; } k.hop = false; k.vy = 0; }
    } else if (T.onPad(k.s, k.d) && k.padCd <= 0) { k.padCd = .8; this.boost(k, 1); }

    /* laps */
    const lap = Math.floor(k.prog / T.L) + 1;
    if (go && !k.done) {
      if (lap > k.lap && this.mode !== 'demo') {
        const lt = this.t - k.lapT; k.laps.push(lt); k.lapT = this.t; k.lap = lap;
        if (this.mode === 'trial') this.ghostLap(lt);
        if (lap > LAPS) { k.done = true; k.time = this.t; k.lap = LAPS; this.finished++; k.item = null; k.drift = 0; this.rank(); this.send('finish', k, { time: k.time, laps: k.laps }); this.emit('finish', k); }
        else this.emit('lap', k, lt);
      }
    }
    this.sparks(k, off, dt);
  }

  sparks(k, off, dt) {
    if (Math.random() > dt * 60) return;
    const f = this.fx, sx = Math.sin(k.hdg), cx = Math.cos(k.hdg), rear = s => [k.x - sx * 1.3 - cx * s * .95, k.y + .25, k.z - cx * 1.3 + sx * s * .95];
    if (k.drift && k.tier && !k.air) for (const s of [-1, 1]) { const p = rear(s); f.add(p[0], p[1], p[2], (Math.random() - .5) * 7, 3 + Math.random() * 5, (Math.random() - .5) * 7, TIERS[k.tier - 1][1], .28); }
    else if (k.drift && !k.air) { const p = rear(k.drift); f.add(p[0], p[1], p[2], 0, 1.5, 0, 0xf2ecff, .3, 0); }
    if (k.boost || k.kiteT) for (const s of [-.42, .42]) { const p = rear(s); f.add(p[0], p[1] + .5, p[2], Math.sin(k.dir) * k.spd * .5, 1, Math.cos(k.dir) * k.spd * .5, Math.random() < .5 ? 0xff8a1f : 0xffe066, .2, 0); }
    if (off && !k.air && k.spd > 12 && Math.random() < .6) { const p = rear(Math.random() < .5 ? -1 : 1); f.add(p[0], p[1], p[2], (Math.random() - .5) * 4, 4, (Math.random() - .5) * 4, this.def.ground[1], .4); }
  }

  bump() {
    const K = this.karts;
    for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
      const a = K[i], b = K[j]; if (Math.abs(a.y - b.y) > 2) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || .01, R = 2.35; if (d > R || (a.net && b.net)) continue;
      const nx = dx / d, nz = dz / d, o = R - d, wa = a.r.wgt + 2, wb = b.r.wgt + 2, fa = wb / (wa + wb), fb = 1 - fa; if (!a.net) { a.x -= nx * o * fa; a.z -= nz * o * fa; } if (!b.net) { b.x += nx * o * fb; b.z += nz * o * fb; }
      const v = (Math.sin(a.dir) * a.spd - Math.sin(b.dir) * b.spd) * nx + (Math.cos(a.dir) * a.spd - Math.cos(b.dir) * b.spd) * nz, p = clamp(v * .5 + 3, 2, 14);
      if (!a.net) { a.kx -= nx * p * fa; a.kz -= nz * p * fa; } if (!b.net) { b.kx += nx * p * fb; b.kz += nz * p * fb; } if (v > 3) this.emit('bump', a.player >= 0 ? a : b);
      if (a.kiteT && !b.kiteT) this.hit(b, a); if (b.kiteT && !a.kiteT) this.hit(a, b);
    }
  }

  /* ---------- rivals ---------- */
  think(k, dt) {
    const T = this.track, A = k.ai, I = k.inp; A.wob += dt;
    if (this.state !== 'go') { I.gas = 0; return; }
    // Rivals ease off when well ahead of the best player and push when behind, so races stay close.
    let lead = null; for (const p of this.humans) if (!p.done && (!lead || p.prog > lead.prog)) lead = p;
    const gap = lead && this.mode !== 'demo' ? clamp((lead.prog - k.prog) / 130, -1, 1) : 0;
    A.pace = k.done && k.player >= 0 ? .8 : (this.mode === 'demo' ? .9 : this.speed.ai * A.skill * (1 + gap * (gap > 0 ? .08 : .07)));
    const ahead = 9 + k.spd * .3; let bend = 0; for (let j = 2; j < 13; j++) bend += T.k[(k.idx + j) % T.N]; bend /= 11;
    let want = A.lane * .7 + Math.sin(A.wob * .45) * 1.2 - clamp(bend * 42, -1, 1) * T.hw * .5;
    if (!k.item && !k.roll) { let b = null, bd = 1e9; for (const p of this.parcels) { const s = T.wrap(p.s - k.s); if (p.off <= 0 && s > 4 && s < 48) { const q = Math.abs(p.d - k.d) + s * .1; if (q < bd) { bd = q; b = p; } } } if (b) want = b.d; }
    for (const h of this.things) if (h.type === 'blob') { const s = T.wrap(h.s - k.s); if (s < 34 && Math.abs(h.d - want) < 3.2) want = h.d + (h.d > 0 ? -4.4 : 4.4); }
    A.d = damp(A.d, clamp(want, -T.hw + 1.6, T.hw - 1.6), 2.6, dt);
    T.at(k.s + ahead, A.d, this.tmp); const e = angDiff(Math.atan2(this.tmp.x - k.x, this.tmp.z - k.z), k.hdg);
    I.steer = clamp(-e * 3.2, -1, 1); I.gas = 1; I.brake = 0;
    // drift through long bends for a boost, like a player would
    const sharp = Math.abs(bend) > .017 && k.spd > 26 && k.r.han + k.r.acc > 3;
    if (!k.drift) { I.drift = sharp && !k.air && Math.sign(-bend) === Math.sign(I.steer) && Math.abs(I.steer) > .35 && Math.abs(k.d) < T.hw - 1.5 ? 1 : (k.air && k.hop && I.drift ? 1 : 0); }
    else I.drift = Math.abs(bend) > .009 && -e * k.drift > -.2 && Math.abs(k.d) < T.hw ? 1 : 0;
    if (k.spd < 5 && !k.spin) { A.stuck += dt; if (A.stuck > 1.6) { k.hdg = k.dir = k.th; k.spd = 12; A.stuck = 0; } } else A.stuck = 0;
    if (k.item && !k.done && (A.wait -= dt) <= 0) {
      const next = this.order[k.rank - 2], prev = this.order[k.rank], near = o => o && Math.abs(o.prog - k.prog) < 40, it = k.item;
      const ok = it === 'blob' ? near(prev) : it === 'gum' ? next && near(next) && Math.abs(bend) < .008 : it === 'horn' ? this.karts.some(o => o !== k && Math.hypot(o.x - k.x, o.z - k.z) < 13) : it.startsWith('fizz') ? Math.abs(bend) < .01 : true;
      if (ok || A.wait < -9) { I.item = 1; A.wait = 1.2 + Math.random() * 2.5; }
    }
  }

  /* ---------- items ---------- */
  pick(k) {
    const n = this.karts.length, x = (k.rank - 1) / Math.max(1, n - 1) * 2, i = Math.min(1, x | 0), t = x - i, w = Object.entries(ITEM_ODDS).map(([id, o]) => [id, lerp(o[i], o[i + 1], t)]);
    let r = Math.random() * w.reduce((a, b) => a + b[1], 0); for (const [id, v] of w) if ((r -= v) <= 0) return id; return 'fizz';
  }
  use(k) {
    const it = k.item, fx = Math.sin(k.hdg), fz = Math.cos(k.hdg); if (--k.uses <= 0) k.item = null; else if (it === 'fizz3') k.ai.wait = 1.4;
    if (it === 'fizz' || it === 'fizz3') this.boost(k, 1.25, 1.04);
    if (it === 'bubble') k.shield = 9;
    if (it === 'kite') { k.kiteT = 4.2; k.drift = 0; k.inv = 4.6; }
    let shot = null; if (it === 'horn') this.honk(k, k.x, k.y, k.z);
    if (it === 'blob') shot = { x: k.x - fx * 3.4, y: k.y, z: k.z - fz * 3.4, life: 45 };
    if (it === 'gum') shot = { x: k.x + fx * 3, y: k.y + .9, z: k.z + fz * 3, vx: Math.sin(k.dir) * 74, vz: Math.cos(k.dir) * 74, life: 5 };
    if (it === 'buzz') shot = { x: k.x, y: k.y + 1.5, z: k.z, s: k.s + 3, d: k.d, prog: k.prog + 3, target: this.order[k.rank - 2] || null, life: 11 };
    if (shot) { shot.id = k.i + '-' + (this.shots = (this.shots || 0) + 1); this.spawn(it, k, shot); }
    this.send('use', k, Object.assign({ it, t: this.t, x: k.x, y: k.y, z: k.z }, shot, { target: shot && shot.target ? shot.target.i : -1 }));
    this.emit('use', k, it);
  }
  honk(k, x, y, z) { this.fx.burst(x, y + 1, z, [0xf25c54, 0xffc928, 0xffffff], 60, 22); for (const o of this.karts) if (o !== k && Math.hypot(o.x - x, o.z - z) < 17 && Math.abs(o.y - y) < 6) this.hit(o, k); }
  spawn(type, own, o, more) {
    const m = new THREE.Mesh(PICK[type], LIT); m.castShadow = true; m.position.set(o.x, o.y, o.z); this.scene.add(m);
    const l = this.track.locate(o.x, o.z, own.idx); this.things.push(Object.assign({ type, own, m, i: l.i, s: l.s, d: l.d, age: 0 }, o, more)); if (type === 'blob') m.rotation.y = own.hdg + Math.PI;
  }
  hit(k, by) {
    if (k.net || k.inv > 0 || k.kiteT || k.done) return false; // each device decides hits on its own karts
    this.send('hit', k, { by: by ? by.i : -1, pop: k.shield ? 1 : 0 });
    if (k.shield) { k.shield = 0; k.inv = .8; this.fx.burst(k.x, k.y + 1, k.z, 0x7bdff2, 22); this.emit('pop', k); return true; }
    k.spin = 1.15; k.inv = HIT_INVULN; k.boost = 0; k.drift = 0; k.charge = k.tier = 0; const n = Math.min(3, k.berries); k.berries -= n;
    this.fx.burst(k.x, k.y + 1, k.z, [0x7a1fd1, 0xffe066, 0xffffff], 14 + n * 5); if (!k.air) { k.vy = 7; k.air = true; k.airT = 0; k.hop = true; } this.emit('hit', k, by); return true;
  }
  moveThings(step0) {
    const T = this.track;
    this.things = this.things.filter(h => {
      let dt = step0; if (h.lag > 0) { const c = Math.min(h.lag, .03); h.lag -= c; dt += c; } // catch up on time spent travelling the network
      h.age += dt; h.life -= dt;
      if (h.type === 'gum') {
        h.x += h.vx * dt; h.z += h.vz * dt; let l = T.locate(h.x, h.z, h.i, 10); const lim = T.lim - .8;
        if (Math.abs(l.d) > lim) { const rx = -l.tz, rz = l.tx, s = Math.sign(l.d), v = h.vx * rx + h.vz * rz; if (v * s > 0) { h.vx -= 2 * v * rx; h.vz -= 2 * v * rz; } h.x -= rx * (Math.abs(l.d) - lim) * s; h.z -= rz * (Math.abs(l.d) - lim) * s; }
        h.i = l.i; h.y = damp(h.y, l.y + .95, 14, dt); if (h.y < l.y + .95) h.y = l.y + .95; h.m.rotation.x += dt * 14; h.m.rotation.y += dt * 3;
      } else if (h.type === 'buzz') {
        const g = h.target, v = 64 * this.speed.k; if (g && (g.done || g.kiteT)) h.target = null; let step = v * dt;
        if (h.target) { h.d = damp(h.d, h.target.d, 3.5, dt); step = Math.min(step, Math.max(h.target.spd * dt + .15, h.target.prog - h.prog)); } else h.life -= dt * 1.5;
        h.prog += step; const p = T.at(h.prog, h.d, this.tmp); h.x = p.x; h.z = p.z; h.y = p.y + 1.4 + Math.sin(h.age * 9) * .3; if (h.target && Math.abs(h.target.prog - h.prog) < 6) h.y = damp(h.y, h.target.y + 1, 20, dt); h.m.rotation.y = p.th; h.m.rotation.z = Math.sin(h.age * 30) * .25; h.i = T.idx(h.prog);
      } else h.m.scale.set(1 + Math.sin(h.age * 5) * .06, 1 - Math.sin(h.age * 5) * .08, 1 + Math.sin(h.age * 5) * .06);
      h.m.position.set(h.x, h.y, h.z);
      let gone = h.life <= 0;
      if (!gone) for (const k of this.karts) { if (k.net || (k === h.own && h.age < (h.type === 'blob' ? 1 : h.type === 'gum' ? .7 : 99))) continue; if (Math.abs(k.y - h.y) < 2.6 && Math.hypot(k.x - h.x, k.z - h.z) < 2.3) { this.hit(k, h.own); this.send('gone', k, { id: h.id }); gone = true; break; } }
      if (gone) { this.scene.remove(h.m); this.fx.burst(h.x, h.y, h.z, h.type === 'blob' ? 0x9b5de5 : h.type === 'gum' ? 0x19b5a5 : 0xffc928, 10); }
      return !gone;
    });
  }
  pickups(dt) {
    if (!this.bm) return; const t = this.clock;
    for (const p of this.parcels) {
      if (p.off > 0) { p.off -= dt; p.m.visible = p.off <= 0; continue; }
      p.m.rotation.y = t * 1.6 + p.d; p.m.position.y = p.y + 1.7 + Math.sin(t * 2.4 + p.d) * .2;
      for (const k of this.karts) if (!k.net && Math.abs(k.y - p.y) < 3 && Math.hypot(k.x - p.x, k.z - p.z) < 2.3) { p.off = 2.2; p.m.visible = false; this.fx.burst(p.x, p.y + 1, p.z, [0xff5d8f, 0xffe066, 0xffffff], 12); if (!k.item && !k.roll && !k.done) k.roll = 1.3; this.send('parcel', k, { n: this.parcels.indexOf(p) }); this.emit('parcel', k); break; }
    }
    this.berries.forEach((b, i) => {
      if (b.off > 0) b.off -= dt; else for (const k of this.karts) if (!k.net && Math.abs(k.y - b.y) < 2.6 && Math.hypot(k.x - b.x, k.z - b.z) < 1.9) { b.off = 9; if (k.berries < 10) k.berries++; this.send('berry', k, { n: i }); this.emit('berry', k); break; }
      this.dm.position.set(b.x, b.y + Math.sin(t * 3 + i) * .12, b.z); this.dm.rotation.y = t * 2 + i; this.dm.scale.setScalar(b.off > 0 ? .001 : 1.15); this.dm.updateMatrix(); this.bm.setMatrixAt(i, this.dm.matrix);
    }); this.bm.instanceMatrix.needsUpdate = true;
  }

  /* ---------- online races ----------
     Every device drives its own karts and tells the others where they are. The host also drives the computer
     rivals. Karts marked "net" belong to another device, so here they only follow what they are told. */
  send(e, k, d) { if (this.net) this.net.send(e, k.i, d); }
  joinUp() {
    for (const k of this.karts) { k.human = this.net.names[k.r.id] || ''; k.net = k.player < 0 && (!this.net.host || !!k.human); k.ex = k.ey = k.ez = k.eh = 0; k.snap = null; if (k.human && k.net) this.nameTag(k); }
    this.humans = this.karts.filter(k => k.player >= 0 || k.human);
  }
  nameTag(k) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.font = '900 34px Rubik, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(250, g.measureText(k.human).width + 34); g.fillStyle = '#2b0f1fcc'; g.beginPath(); g.moveTo(128 - w / 2 + 20, 6); g.arcTo(128 + w / 2, 6, 128 + w / 2, 58, 20); g.arcTo(128 + w / 2, 58, 128 - w / 2, 58, 20); g.arcTo(128 - w / 2, 58, 128 - w / 2, 6, 20); g.arcTo(128 - w / 2, 6, 128 + w / 2, 6, 20); g.fill();
    g.fillStyle = '#7bdff2'; g.fillText(k.human, 128, 34, 216); k.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, depthTest: false })); k.tag.renderOrder = 5; k.tag.scale.set(5.2, 1.3, 1); k.tag.position.y = 4.5; k.m.root.add(k.tag);
  }
  // One kart's position and motion as a short list of numbers.
  pack(k) {
    const a = (v, n) => Math.round(v * n) / n, f = (k.air ? 1 : 0) | (k.hop ? 2 : 0) | (k.boost ? 4 : 0) | (k.kiteT ? 8 : 0) | (k.inv ? 16 : 0) | (k.trick ? 32 : 0);
    return [k.i, a(this.t, 1e3), a(k.x, 100), a(k.y, 100), a(k.z, 100), a(k.hdg % (Math.PI * 2), 1e3), a(k.dir % (Math.PI * 2), 1e3), a(k.spd, 100), a(k.w || 0, 1e3), a(k.st, 100), a(k.vy, 100), a(k.prog, 100), f, k.drift, k.tier, a(k.shield, 10), a(k.spin, 100), k.berries];
  }
  // Where a remote kart should be right now, given its last report. A report can be slightly newer than our last frame, so age can be negative.
  guess(n) {
    const age = clamp(this.t - n.t, -.15, .6), mid = n.dir + n.w * age / 2;
    return { age, x: n.x + Math.sin(mid) * n.spd * age, z: n.z + Math.cos(mid) * n.spd * age, y: n.air ? n.y + n.vy * age - GRAV * age * age / 2 : n.y, hdg: n.hdg + n.w * age, dir: n.dir + n.w * age };
  }
  take(a) {
    if (!Array.isArray(a) || a.length !== 18 || !a.every(Number.isFinite)) return false; const k = this.karts[a[0]]; if (!k || !k.net || (k.snap && a[1] <= k.snap.t)) return false;
    const f = a[12] | 0, n = { raw: a, t: a[1], x: a[2], y: a[3], z: a[4], hdg: a[5], dir: a[6], spd: clamp(a[7], -20, 130), w: clamp(a[8], -6, 6), st: clamp(a[9], -1, 1), vy: clamp(a[10], -60, 40), prog: a[11], air: f & 1, spin: clamp(a[16], 0, 2) };
    const g = this.guess(n); k.ex = k.x - g.x; k.ey = k.y - g.y; k.ez = k.z - g.z; k.eh = angDiff(k.hdg, g.hdg); if (!k.snap && this.t > 2 || Math.hypot(k.ex, k.ez) > 16) k.ex = k.ey = k.ez = k.eh = 0;
    k.snap = n; k.hop = !!(f & 2); k.boost = f & 4 ? .3 : 0; k.kiteT = f & 8 ? .3 : 0; k.inv = f & 16 ? .3 : 0; if (f & 32 && !k.trick) k.trickSpin = 0; k.trick = f & 32 ? 1 : 0;
    k.drift = Math.sign(a[13]); k.tier = clamp(a[14] | 0, 0, 3); k.shield = clamp(a[15], 0, 9); k.berries = clamp(a[17] | 0, 0, 10); return true;
  }
  follow(k, dt) {
    const n = k.snap; if (!n) return; const g = this.guess(n), q = Math.exp(-9 * dt), T = this.track; k.ex *= q; k.ey *= q; k.ez *= q; k.eh *= q;
    k.x = g.x + k.ex; k.z = g.z + k.ez; k.hdg = g.hdg + k.eh; k.dir = g.dir; k.spd = n.spd; k.vy = n.vy - GRAV * g.age * (n.air ? 1 : 0); k.st = damp(k.st, n.st, 11, dt); k.spin = Math.max(0, n.spin - g.age); k.shield = Math.max(0, k.shield - dt);
    k.prog = n.prog + n.spd * g.age; const l = T.locate(k.x, k.z, T.idx(k.prog)); k.s = l.s; k.d = l.d; k.idx = l.i; k.th = l.th; k.ground = l.y;
    k.air = !!n.air && g.y + k.ey > l.y; k.y = k.air ? g.y + k.ey : l.y; k.lap = clamp(Math.floor(k.prog / T.L) + 1, 1, LAPS); this.sparks(k, Math.abs(k.d) > T.hw + .8, dt);
  }
  // Something happened to a kart on another device. Returns false if the message makes no sense.
  netEvent(e, i, d) {
    const k = this.karts[i], n = v => Number.isFinite(v) ? v : 0; if (!k || !k.net || !d || typeof d !== 'object') return false;
    if (e === 'use') {
      if (typeof d.it !== 'string' || !Object.keys(ITEMS).includes(d.it)) return false; if (d.it === 'horn') this.honk(k, n(d.x), n(d.y), n(d.z));
      if (d.it === 'blob' || d.it === 'gum' || d.it === 'buzz') { if (this.things.length > 60) return false; this.spawn(d.it, k, { id: String(d.id).slice(0, 12), x: n(d.x), y: n(d.y), z: n(d.z), vx: clamp(n(d.vx), -80, 80), vz: clamp(n(d.vz), -80, 80), life: clamp(n(d.life), 0, 45), lag: clamp(this.t - n(d.t), 0, 1) }, d.it === 'buzz' ? { s: n(d.s), d: n(d.d), prog: n(d.prog), target: this.karts[d.target] || null } : {}); }
      this.emit('use', k, d.it); return true;
    }
    if (e === 'gone') { const h = this.things.find(h => h.id === d.id); if (h) { this.things = this.things.filter(o => o !== h); this.scene.remove(h.m); this.fx.burst(h.x, h.y, h.z, h.type === 'blob' ? 0x9b5de5 : h.type === 'gum' ? 0x19b5a5 : 0xffc928, 10); } return true; }
    if (e === 'hit') { this.fx.burst(k.x, k.y + 1, k.z, d.pop ? 0x7bdff2 : [0x7a1fd1, 0xffe066, 0xffffff], 20); if (!d.pop) this.emit('hit', k, this.karts[d.by]); return true; }
    if (e === 'parcel') { const p = this.parcels[d.n]; if (!p) return false; p.off = 2.2; p.m.visible = false; this.fx.burst(p.x, p.y + 1, p.z, [0xff5d8f, 0xffe066, 0xffffff], 12); return true; }
    if (e === 'berry') { const b = this.berries[d.n]; if (!b) return false; b.off = 9; return true; }
    if (e === 'finish') { if (k.done) return false; k.done = true; k.time = n(d.time) > 5 ? d.time : this.t; k.laps = Array.isArray(d.laps) ? d.laps.slice(0, LAPS).map(n) : []; this.finished++; this.rank(); this.emit('finish', k); return true; }
    return false;
  }
  // Someone left: a computer driver takes over their kart. Only the host drives it.
  takeOver(k) {
    k.human = ''; if (k.tag) { k.m.root.remove(k.tag); k.tag.material.map.dispose(); k.tag.material.dispose(); k.tag = null; } this.humans = this.humans.filter(o => o !== k); if (!this.net.host || !k.net) return;
    k.net = false; k.snap = null; k.lap = clamp(Math.floor(k.prog / this.L) + 1, 1, LAPS); k.lapT = this.t; k.ai.d = k.d; k.ai.stuck = 0; k.trick = 0; k.drift = 0; k.kiteT = 0; k.boost = 0; k.spin = 0; k.air = false; k.y = k.ground; k.gvy = 0; k.vy = 0; k.driftHeld = false;
  }

  /* ---------- drawing ---------- */
  pose(k, dt) {
    const m = k.m, T = this.track; m.root.position.set(k.x, k.y, k.z);
    const lead = T.at(k.s + 1.6, k.d, this.tmp).y, tail = T.at(k.s - 1.6, k.d, this.tmp).y, face = Math.cos(k.hdg - k.th);
    const want = k.air && !k.hop ? clamp(-k.vy * .022, -.3, .35) : clamp(-(lead - tail) / 3.2, -.5, .5) * face; k.pitch = damp(k.pitch, want, 12, dt);
    m.root.rotation.set(0, k.hdg, 0); let spin = 0;
    if (k.spin > 0) spin = (1.15 - k.spin) / 1.15 * Math.PI * 4;
    if (k.trick) { k.trickSpin += dt * 9; spin = -Math.min(k.trickSpin, Math.PI * 2); }
    k.lean = damp(k.lean || 0, k.drift ? -k.drift * .42 - k.st * .12 : -k.st * .12, 9, dt);
    m.body.rotation.set(k.pitch, k.lean + spin, k.st * .05 + (k.drift || 0) * .05);
    m.drv.rotation.set(0, -k.st * .25, k.st * .16); m.drv.position.y = .62 + Math.sin(this.clock * 24 + k.i) * .012 * Math.min(1, k.spd / 20);
    m.wheels.forEach((w, i) => { if (i < 2) w.rotation.y = -k.st * .42; w.children[0].rotation.x += k.spd * dt / .37; });
    if (k.kiteT) m.body.position.y = damp(m.body.position.y, .7, 6, dt); else m.body.position.y = damp(m.body.position.y, 0, 10, dt);
    k.bub.visible = k.shield > 0 && (k.shield > 2 || Math.sin(this.clock * 24) > 0); k.kite.visible = k.kiteT > 0; k.kite.rotation.z = Math.sin(this.clock * 6) * .2;
    m.root.visible = !(k.inv > 0 && !k.spin && !k.kiteT && Math.sin(this.clock * 40) > .4);
    k.sh.position.set(k.x, k.ground + .1, k.z); k.sh.rotation.set(-Math.PI / 2 + 0, k.hdg, 0); k.sh.rotateX(k.air ? 0 : k.pitch); k.sh.scale.setScalar(clamp(1 - (k.y - k.ground) * .07, .45, 1));
  }
  view(i, aspect, dt) {
    const c = this.cams[i], cam = c.cam;
    if (this.mode === 'demo') { // slow swoops around the leader for the title screen
      const k = this.order[1] || this.order[0], a = this.clock * .22; c.lx = damp(c.lx === undefined ? k.x : c.lx, k.x, 5, dt); c.lz = damp(c.lz === undefined ? k.z : c.lz, k.z, 5, dt); c.ly = damp(c.ly || k.y, k.y, 4, dt);
      const yaw = k.dir + Math.PI + Math.sin(a) * .9; c.yaw = c.yaw === null ? yaw : c.yaw + angDiff(yaw, c.yaw) * Math.min(1, dt * 1.6); cam.position.set(c.lx + Math.sin(c.yaw) * 15, c.ly + 6.4 + Math.sin(a * 1.3) * 1.6, c.lz + Math.cos(c.yaw) * 15); cam.lookAt(c.lx, c.ly + 3.2, c.lz); cam.fov = aspect < .8 ? 78 : 58;
    } else {
      const k = this.players[i], done = k.done, target = k.kiteT ? k.hdg : k.dir + angDiff(k.hdg, k.dir) * .45;
      if (c.yaw === null) { c.yaw = k.hdg; c.y = k.y; c.x = k.x; }
      c.yaw += angDiff(target, c.yaw) * (1 - Math.exp(-6.5 * dt)); c.y = damp(c.y, Math.max(k.y, k.ground), k.air ? 7 : 14, dt); c.fov = damp(c.fov, k.boost || k.kiteT ? 80 : 66, 5, dt); c.shake = Math.max(0, c.shake - dt * 3);
      c.swing = done ? (c.swing || 0) + dt * .5 : 0; const intro = this.state === 'count' ? smooth((this.count - 1.6) / 2.4) : 0, yaw = c.yaw + Math.PI + c.swing + intro * 2.4, r = 8.2 + intro * 6 - (c.fov - 66) * .06, h = 3.9 + intro * 4;
      const j = c.shake * .4; cam.position.set(k.x + Math.sin(yaw) * r + (Math.random() - .5) * j, c.y + h + (Math.random() - .5) * j, k.z + Math.cos(yaw) * r);
      const f = 4.5 * (1 - Math.min(1, intro + c.swing)); cam.lookAt(k.x + Math.sin(c.yaw) * f, c.y + 1.7, k.z + Math.cos(c.yaw) * f); cam.fov = c.fov * (aspect < 1 ? 1.16 : aspect > 2.4 ? .8 : 1);
    }
    for (const k of this.humans) if (k.tag) { // friends' names grow with distance, so you can always read them
      const q = clamp(Math.hypot(k.x - cam.position.x, k.z - cam.position.z) / 17, .55, 9); k.tag.scale.set(5.2 * q, 1.3 * q, 1); k.tag.position.y = 3.6 + .9 * q; }
    cam.aspect = aspect; cam.updateProjectionMatrix(); this.track.sky.position.set(cam.position.x, 0, cam.position.z);
    if (this.o.quality.shadows) { const k = this.players[0] || this.order[0], s = this.sun, gx = Math.round((k.x + Math.sin(k.dir) * 22) / 2) * 2, gz = Math.round((k.z + Math.cos(k.dir) * 22) / 2) * 2; s.target.position.set(gx, k.y, gz); s.position.set(gx + 60, k.y + 90, gz + 50); }
    if (this.snow) { const p = this.snow.geometry.attributes.position, a = p.array, o = cam.position, w = v => ((v % 80) + 80) % 80; this.snow.position.set(o.x - 40, o.y - 40, o.z - 40); const dx = o.x - (c.px === undefined ? o.x : c.px), dy = o.y - (c.py === undefined ? o.y : c.py), dz = o.z - (c.pz === undefined ? o.z : c.pz); for (let n = 0; n < a.length; n += 3) { a[n] = w(a[n] - dx + Math.sin(n) * dt * 2); a[n + 1] = w(a[n + 1] - dy - dt * 7); a[n + 2] = w(a[n + 2] - dz); } p.needsUpdate = true; c.px = o.x; c.py = o.y; c.pz = o.z; }
    return cam;
  }

  /* ---------- time trial ghost: replays your best lap ---------- */
  setupGhost(g) { this.ghost = g && g.path && g.path.length ? g : null; this.rec = []; this.recT = 0; this.gm = null; if (this.ghost) this.showGhost(this.players[0].r); }
  showGhost(r) { if (this.gm) return; const gr = RACERS.find(x => x.id === this.ghost.racer) || r; const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: .38, depthWrite: false }); this.gm = makeKart(gr, m); this.gm.kartShadow = 0; this.gm.root.traverse(o => o.castShadow = false); this.scene.add(this.gm.root); this.gm.root.visible = false; }
  stepGhost(dt) {
    const k = this.players[0]; if (this.state !== 'go') return; const lt = this.t - k.lapT;
    if (!k.done) while (this.recT <= lt) { this.rec.push([+k.x.toFixed(2), +k.y.toFixed(2), +k.z.toFixed(2), +(k.hdg + (k.lean || 0)).toFixed(2)]); this.recT += .1; }
    if (this.ghost && this.gm) { const P = this.ghost.path, i = Math.floor(lt / .1), a = P[i], b = P[i + 1], r = this.gm.root; r.visible = !!(a && b) && !k.done; if (r.visible) { const t = lt / .1 - i; r.position.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)); r.rotation.y = a[3] + angDiff(b[3], a[3]) * t; } }
  }
  ghostLap(lt) {
    const best = !this.ghost || lt < this.ghost.time; if (best) { this.ghost = { time: lt, racer: this.players[0].r.id, path: this.rec }; this.showGhost(this.players[0].r); this.newBest = true; this.emit('best', this.players[0], this.ghost); }
    this.rec = []; this.recT = 0;
  }

  results() { // unfinished racers get an estimated time from their pace so far
    this.rank(); return this.order.map(k => ({ id: k.r.id, name: k.r.name, player: k.player, human: k.human || '', done: k.done, time: k.done ? k.time : this.t + Math.max(.5, (LAPS * this.L - k.prog) / Math.max(20, k.prog / Math.max(1, this.t))), laps: k.laps }));
  }
  dispose() {
    const keep = new Set([LIT, GLOW]), keepG = new Set(Object.values(PICK)); for (const id in racerCache) { const c = racerCache[id]; keepG.add(c.kart); keepG.add(c.drv); keepG.add(c.wheel); }
    this.scene.traverse(o => { if (o.geometry && !keepG.has(o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material && !keep.has(o.material)) { if (o.material.map && o.material.map !== blobTex) o.material.map.dispose(); o.material.dispose(); } });
    if (this.sun.shadow.map) this.sun.shadow.map.dispose();
  }
}
