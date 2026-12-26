// Turns a track definition into a drivable, decorated world.
// "s" is distance along the track, "d" is distance to the right of its centre line.

const SHOULDER = 6;

function trackCurve(def) {
  const c = new THREE.CatmullRomCurve3(def.pts.map(p => new THREE.Vector3(p[0] * def.scale, p[2], p[1] * def.scale)), true, 'centripetal');
  c.arcLengthDivisions = 1200;
  return c;
}

class Track {
  constructor(def, quality) {
    this.def = def; this.group = new THREE.Group(); this.spin = [];
    const curve = trackCurve(def);
    this.L = curve.getLength();
    const N = this.N = Math.round(this.L / 3);
    this.seg = this.L / N; this.hw = def.hw; this.lim = def.hw + SHOULDER;
    const f = () => new Float32Array(N);
    this.x = f(); this.y = f(); this.z = f(); this.tx = f(); this.tz = f(); this.k = f();
    for (let i = 0; i < N; i++) { const p = curve.getPointAt(i / N); this.x[i] = p.x; this.y[i] = p.y; this.z[i] = p.z; }
    for (let i = 0; i < N; i++) {
      const a = (i + N - 1) % N, b = (i + 1) % N, dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l;
    }
    const raw = f();
    for (let i = 0; i < N; i++) { const b = (i + 1) % N; raw[i] = angDiff(Math.atan2(this.tx[b], this.tz[b]), Math.atan2(this.tx[i], this.tz[i])) / this.seg; }
    for (let i = 0; i < N; i++) { let t = 0; for (let j = -3; j <= 3; j++) t += raw[(i + j + N) % N]; this.k[i] = t / 7; }
    this.ramps = def.ramps.map(r => ({ s: r * this.L, len: 11, h: 2.7, w: 5.2 }));
    this.ice = def.ice.map(r => r.map(v => v * this.L));
    this.pads = def.pads.map(p => ({ s: p[0] * this.L, d: p[1], len: 9, w: 2.6 }));
    this.loc = { i: 0, s: 0, d: 0, y: 0, th: 0, k: 0, tx: 0, tz: 0 };
    this.build(quality);
  }

  /* ---- queries used every frame ---- */
  wrap(s) { s %= this.L; return s < 0 ? s + this.L : s; }
  idx(s) { return Math.floor(this.wrap(s) / this.seg) % this.N; }

  // Nearest place on the track, searching only near the last known index so bridges don't confuse it.
  locate(x, z, i0, win = 7) {
    const N = this.N; let best = 1e9, bi = i0;
    for (let j = -win; j <= win; j++) { const i = (i0 + j + N) % N, dx = x - this.x[i], dz = z - this.z[i], q = dx * dx + dz * dz; if (q < best) { best = q; bi = i; } }
    let a = (x - this.x[bi]) * this.tx[bi] + (z - this.z[bi]) * this.tz[bi];
    if (a < 0) { bi = (bi + N - 1) % N; a = (x - this.x[bi]) * this.tx[bi] + (z - this.z[bi]) * this.tz[bi]; }
    const n = (bi + 1) % N, t = clamp(a / this.seg, 0, 1), o = this.loc;
    let tx = lerp(this.tx[bi], this.tx[n], t), tz = lerp(this.tz[bi], this.tz[n], t); const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    o.i = bi; o.s = (bi + t) * this.seg; o.tx = tx; o.tz = tz; o.th = Math.atan2(tx, tz); o.k = this.k[bi];
    o.d = -(x - lerp(this.x[bi], this.x[n], t)) * tz + (z - lerp(this.z[bi], this.z[n], t)) * tx;
    o.y = lerp(this.y[bi], this.y[n], t) + this.rampAt(o.s, o.d);
    return o;
  }
  rampAt(s, d) {
    for (const r of this.ramps) { const a = this.wrap(s - r.s); if (a < r.len && Math.abs(d) < r.w) return a / r.len * r.h; }
    return 0;
  }
  onIce(s, d) { return Math.abs(d) < this.hw && this.ice.some(r => s > r[0] && s < r[1]); }
  onPad(s, d) { return this.pads.some(p => this.wrap(s - p.s) < p.len && Math.abs(d - p.d) < p.w); }
  at(s, d, out) {
    s = this.wrap(s); const i = Math.floor(s / this.seg) % this.N, n = (i + 1) % this.N, t = s / this.seg - Math.floor(s / this.seg);
    const tx = lerp(this.tx[i], this.tx[n], t), tz = lerp(this.tz[i], this.tz[n], t);
    out.x = lerp(this.x[i], this.x[n], t) - tz * d; out.z = lerp(this.z[i], this.z[n], t) + tx * d;
    out.y = lerp(this.y[i], this.y[n], t) + this.rampAt(s, d); out.th = Math.atan2(tx, tz); return out;
  }

  /* ---- ground under and around the track ---- */
  probe(x, z) {
    let best = 1e9, y = 0, low = 1e9; const cor = (this.lim + 7) ** 2;
    for (let i = 0; i < this.N; i++) { const dx = x - this.x[i], dz = z - this.z[i], q = dx * dx + dz * dz; if (q < best) { best = q; y = this.y[i]; } if (q < cor && this.y[i] < low) low = this.y[i]; }
    return { d: Math.sqrt(best), y, low };
  }
  ground(x, z, p = this.probe(x, z)) {
    if (p.low < 1e8) return p.low - .9;
    return lerp(p.y - .9, this.def.hill(x / this.def.scale, z / this.def.scale), smooth((p.d - this.lim - 7) / 42));
  }

  build(q) {
    const def = this.def, R = rng(77), g = this.group, N = this.N;
    // speckle texture: gives the ground a sense of speed
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cx = cv.getContext('2d');
    cx.fillStyle = '#f4f4f4'; cx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 420; i++) { const v = 205 + R() * 50 | 0; cx.fillStyle = `rgb(${v},${v},${v})`; cx.fillRect(R() * 128, R() * 128, 1 + R() * 5, 1 + R() * 4); }
    const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex });

    /* road ribbon */
    const P = [], C = [], U = [], Nn = [];
    const quad = (a, b, c, e, col, n) => { for (const v of [a, b, c, b, e, c]) { P.push(v[0], v[1], v[2]); U.push(v[0] / 11 + v[1] / 11, v[2] / 11); C.push(col.r, col.g, col.b); Nn.push(n[0], n[1], n[2]); } };
    const col = h => new THREE.Color(h), UP = [0, 1, 0];
    const road = col(def.road), dash = col(def.dash), k0 = col(def.kerb[0]), k1 = col(def.kerb[1]), verge = col(def.verge), under = road.clone().multiplyScalar(.55), iceC = col(0xa8e4ff), side = col(def.ground[2]);
    const at = (i, d, y = 0) => { i = (i + N) % N; return [this.x[i] - this.tz[i] * d, this.y[i] + y, this.z[i] + this.tx[i] * d]; };
    const hw = def.hw, edge = this.lim + 1.2, elev = [];
    const bot = [-1, 1].map(s => { const o = []; for (let i = 0; i < N; i++) { const p = at(i, s * edge), h = this.ground(p[0], p[2]); if (p[1] - h > 5) { elev[i] = 1; o.push(p[1] - 1.5); } else o.push(h - 1.5); } return o; });
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, s = i * this.seg, ice = this.ice.some(r => s >= r[0] && s < r[1]);
      const base = ice ? iceC : road.clone().multiplyScalar(i % 2 ? 1 : .965), kb = (i >> 1) % 2 ? k0 : k1, vg = verge.clone().multiplyScalar((i >> 2) % 2 ? 1 : .93);
      const strip = (d0, d1, c) => quad(at(i, d0), at(i, d1), at(j, d0), at(j, d1), c, UP);
      strip(-edge, -hw - 1, vg); strip(-hw - 1, -hw, kb); strip(-hw, -.22, base); strip(-.22, .22, i % 5 < 2 && !ice ? dash : base); strip(.22, hw, base); strip(hw, hw + 1, kb); strip(hw + 1, edge, vg);
      const low = (i, s) => { const p = at(i, s * edge); p[1] = bot[s < 0 ? 0 : 1][i]; return p; }, nx = this.tz[i], nz = -this.tx[i];
      const sc = elev[i] ? k0 : side;
      quad(low(i, -1), at(i, -edge), low(j, -1), at(j, -edge), sc, [nx, 0, nz]);
      quad(at(i, edge), low(i, 1), at(j, edge), low(j, 1), sc, [-nx, 0, -nz]);
      if (elev[i]) quad(at(i, edge, -1.5), at(i, -edge, -1.5), at(j, edge, -1.5), at(j, -edge, -1.5), under, [0, -1, 0]);
    }
    const mk = (P, C, U, Nn, m) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); if (U) b.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (Nn) b.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); else b.computeVertexNormals(); const o = new THREE.Mesh(b, m); o.receiveShadow = true; g.add(o); return o; };
    mk(P, C, U, Nn, mat);

    /* start line, boost pads, ramps: laid just above the road */
    const D = { P: [], C: [] }, over = (s0, s1, d0, d1, c, y = .05) => { const p = {}, v = (s, d) => { this.at(s, d, p); return [p.x, p.y + y, p.z]; }; const a = v(s0, d0), b = v(s0, d1), e = v(s1, d0), h = v(s1, d1); for (const w of [a, b, e, b, h, e]) { D.P.push(...w); D.C.push(c.r, c.g, c.b); } };
    for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) over(-3 + r * 1.5, -1.5 + r * 1.5, -hw + i * hw / 6, -hw + (i + 1) * hw / 6, (r + i) % 2 ? col(0xffffff) : col(0x241a2e));
    for (const p of this.pads) {
      for (let r = 0; r < 3; r++) over(p.s + r * 3, p.s + r * 3 + 3, p.d - p.w, p.d + p.w, col(0xff3d7f), .05);
      for (let r = 0; r < 3; r++) { const s = p.s + r * 3 + .3, w = p.w * .85, o = {}, v = (s, d) => { this.at(s, d, o); return [o.x, o.y + .09, o.z]; }; const y = col(0xffe066);
        for (const q of [[v(s, p.d - w), v(s + 1.4, p.d), v(s + .9, p.d - w)], [v(s + .9, p.d - w), v(s + 1.4, p.d), v(s + 2.4, p.d)], [v(s, p.d + w), v(s + .9, p.d + w), v(s + 1.4, p.d)], [v(s + .9, p.d + w), v(s + 2.4, p.d), v(s + 1.4, p.d)]]) for (const w2 of q) { D.P.push(...w2); D.C.push(y.r, y.g, y.b); } }
    }
    mk(D.P, D.C, null, null, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const RP = [], RC = [];
    for (const r of this.ramps) {
      const a = (s, d, y) => { const p = {}; const keep = this.ramps; this.ramps = []; this.at(r.s + s, d, p); this.ramps = keep; return [p.x, p.y + y, p.z]; };
      const tri = (vs, c) => { for (const v of vs) { RP.push(...v); RC.push(c.r, c.g, c.b); } };
      for (let i = 0; i < 6; i++) { const s0 = i / 6 * r.len, s1 = (i + 1) / 6 * r.len, h0 = i / 6 * r.h + .06, h1 = (i + 1) / 6 * r.h + .06, c = col(i % 2 ? 0xffc928 : 0xff5d3b);
        tri([a(s0, -r.w, h0), a(s0, r.w, h0), a(s1, -r.w, h1), a(s0, r.w, h0), a(s1, r.w, h1), a(s1, -r.w, h1)], c);
        for (const e of [-r.w, r.w]) tri([a(s0, e, 0), a(s1, e, 0), a(s1, e, h1), a(s0, e, 0), a(s1, e, h1), a(s0, e, h0)], col(0x7a2f3d)); }
      tri([a(r.len, -r.w, 0), a(r.len, r.w, 0), a(r.len, r.w, r.h), a(r.len, -r.w, 0), a(r.len, r.w, r.h), a(r.len, -r.w, r.h)], col(0x7a2f3d));
    }
    if (RP.length) mk(RP, RC, null, null, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));

    /* terrain */
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < N; i++) { x0 = Math.min(x0, this.x[i]); x1 = Math.max(x1, this.x[i]); z0 = Math.min(z0, this.z[i]); z1 = Math.max(z1, this.z[i]); }
    this.box = [x0, x1, z0, z1];
    const M = 170, cell = 7; x0 -= M; x1 += M; z0 -= M; z1 += M;
    const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), TP = [], TC = [], TU = [], ix = [];
    const [c0, c1, c2] = def.ground.map(col), wy = def.water ? def.water.y : -99, t = new THREE.Color();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * cell, z = z0 + j * cell, h = this.ground(x, z);
      TP.push(x, h, z); TU.push(x / 11, z / 11);
      if (def.water) t.copy(c0).lerp(c1, smooth((h - wy - 1) / 4)); else t.copy(c0).lerp(c1, smooth(h / 14));
      t.lerp(c2, clamp(.5 + .5 * Math.sin(x * .07) * Math.cos(z * .09), 0, 1) * .55 * (def.water ? smooth((h - wy - 2) / 4) : 1)); TC.push(t.r, t.g, t.b);
      if (i < nx && j < nz) { const a = j * (nx + 1) + i; ix.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(TP, 3)); tg.setAttribute('color', new THREE.Float32BufferAttribute(TC, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(TU, 2)); tg.setIndex(ix); tg.computeVertexNormals();
    const tm = new THREE.Mesh(tg, mat); tm.receiveShadow = true; g.add(tm);
    if (def.water) { const w = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshLambertMaterial({ color: def.water.color, emissive: def.water.color, emissiveIntensity: def.night ? .3 : .02 })); w.rotation.x = -Math.PI / 2; w.position.y = wy; g.add(w); }

    /* scenery */
    const put = {}, drop = (name, x, y, z, ry = 0, s = 1) => (put[name] = put[name] || []).push([x, y, z, ry, s]);
    const scatter = (name, n, gap, far, lo, hi) => { for (let k = 0, tries = 0; k < n && tries < n * 14; tries++) { const x = lerp(this.box[0] - far, this.box[1] + far, R()), z = lerp(this.box[2] - far, this.box[3] + far, R()), p = this.probe(x, z); if (p.d < this.lim + gap || p.d > far + 60) continue; const h = this.ground(x, z, p); if (h < wy + 1) continue; drop(name, x, h - .4, z, R() * 6.28, lerp(lo, hi, R())); k++; } };
    const lineUp = (name, step, off, turn, lo = 1, hi = 1, skip = 0) => { for (let i = 6; i < N - 4; i += step) for (const s of [-1, 1]) { if (R() < skip) continue; const p = at(i, s * (this.lim + off)), q2 = this.probe(p[0], p[2]); if (q2.d < this.lim + off - 1.5 || elev[i]) continue; const h = this.ground(p[0], p[2], q2); if (h < wy + .5) continue; drop(name, p[0], h - .3, p[2], Math.atan2(this.tx[i], this.tz[i]) + (s < 0 ? 1 : -1) * Math.PI / 2 * turn, lerp(lo, hi, R())); } };
    if (def.id === 'bay') {
      scatter('orange', 170, 7, 70, .8, 1.5); lineUp('palm', 9, 5, 0, .9, 1.3, .3); scatter('hut', 14, 9, 30, 1, 1.2);
      drop('lighthouse', 150 * def.scale, -5, 178 * def.scale, 0, 1.3);
      for (let i = 0; i < 9; i++) drop('boat', lerp(-200, 260, R()), wy + .2, lerp(265, 400, R()), R() * 6, lerp(1, 2, R()));
    }
    if (def.id === 'frost') { scatter('pine', 330, 6, 90, .9, 2); scatter('crystal', 34, 5, 30, .7, 1.5); scatter('cabin', 11, 10, 20, 1, 1.2); scatter('rock', 40, 5, 60, .7, 1.8); }
    if (def.id === 'canyon') { scatter('mesa', 30, 24, 110, .7, 1.7); scatter('cactus', 95, 5, 60, .7, 1.4); scatter('rock2', 70, 5, 60, .6, 1.8); scatter('cog', 12, 8, 20, .8, 1.5); scatter('mill', 10, 8, 20, 1, 1.4); (put.mill || []).forEach(m => { const o = Math.sin(m[3]), c = Math.cos(m[3]); drop('blades', m[0] + o * 1.4 * m[4], m[1] + 14.2 * m[4], m[2] + c * 1.4 * m[4], m[3], m[4]); }); }
    if (def.id === 'lantern') { lineUp('stall', 7, 4.5, 1, 1, 1.2, .3); scatter('shopA', 60, 11, 70, .8, 1.3); scatter('shopB', 50, 11, 70, .9, 1.4); scatter('shopC', 40, 14, 90, 1, 1.5); scatter('lamp', 60, 4, 20, 1, 1.2); }
    const maker = { rock2: () => PROPS.rock(0xb4552f), shopA: () => PROPS.shop(11, 0x6a4a9c, 0xffc766), shopB: () => PROPS.shop(17, 0x35508f, 0x8ff0e0), shopC: () => PROPS.shop(25, 0x7d3a78, 0xff9ac0) };
    const dm = new THREE.Object3D();
    const inst = (geo, m, list, shadow) => { const o = new THREE.InstancedMesh(geo, m, list.length); list.forEach((p, i) => { dm.position.set(p[0], p[1], p[2]); dm.rotation.set(0, p[3], 0); dm.scale.setScalar(p[4]); dm.updateMatrix(); o.setMatrixAt(i, dm.matrix); }); o.frustumCulled = false; o.castShadow = shadow; g.add(o); return o; };
    for (const name in put) { const pr = (maker[name] || PROPS[name])(); const o = inst(pr.lit, LIT, put[name], q.shadows); if (pr.glow) inst(pr.glow, GLOW, put[name], false); if (name === 'blades') this.spin.push({ o, list: put[name] }); }

    /* fences */
    const fb = []; for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const p = at(i, s * (this.lim + .5)); fb.push([p, Math.atan2(this.tx[i], this.tz[i]), i]); }
    const fg = new Batch(); fg.add(G.box, 0xffffff, 0, .55, 0, .5, .7, this.seg * .86); const fm = new THREE.InstancedMesh(fg.geo(), LIT, fb.length), fc = def.fence.map(col);
    fb.forEach(([p, a, i], n) => { dm.position.set(p[0], p[1], p[2]); dm.rotation.set(0, a, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); fm.setMatrixAt(n, dm.matrix); fm.setColorAt(n, fc[i % 2]); }); fm.frustumCulled = false; g.add(fm);

    /* bridge pillars, start arch, hanging lanterns */
    const X = new Batch(), XG = new Batch();
    for (let i = 0; i < N; i += 6) if (elev[i]) for (const s of [-1, 1]) {
      const p = at(i, s * (this.lim - 2)); let ok = true;
      for (let j = 0; j < N; j++) { const gap = Math.min(Math.abs(i - j), N - Math.abs(i - j)); if (gap > 12 && Math.hypot(p[0] - this.x[j], p[2] - this.z[j]) < this.lim + 2.5) { ok = false; break; } }
      if (ok) { const h = this.ground(p[0], p[2]) - 2, t = p[1] - 1.4; X.add(G.hex, def.kerb[1], p[0], (h + t) / 2, p[2], 2.6, t - h, 2.6, 0, 0, 0, true); }
    }
    const th = Math.atan2(this.tx[0], this.tz[0]);
    for (const s of [-1, 1]) { const p = at(0, s * (hw + 3)); for (let i = 0; i < 5; i++) X.add(G.cyl, i % 2 ? 0xffffff : 0xd6246e, p[0], p[1] + 1.1 + i * 2.2, p[2], 1.6, 2.25, 1.6); X.add(G.ball, 0x7a1fd1, p[0], p[1] + 12, p[2], 2.6); }
    const bc = document.createElement('canvas'); bc.width = 1024; bc.height = 128; const b2 = bc.getContext('2d');
    b2.fillStyle = '#d6246e'; b2.fillRect(0, 0, 1024, 128); b2.fillStyle = '#fff'; for (let i = 0; i < 32; i++) for (let r = 0; r < 2; r++) if ((i + r) % 2) { b2.fillRect(i * 32, r * 10, 32, 10); b2.fillRect(i * 32, 108 + r * 10, 32, 10); }
    b2.font = '900 74px Rubik, Arial Black, sans-serif'; b2.textAlign = 'center'; b2.textBaseline = 'middle'; b2.fillStyle = '#ffd23f'; b2.fillText('ZOOMBERRY RALLY', 512, 67);
    const bt = new THREE.CanvasTexture(bc);
    for (const f of [0, 1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(2 * hw + 6, 3), new THREE.MeshBasicMaterial({ map: bt })); b.position.set(this.x[0], this.y[0] + 9.6, this.z[0]); b.rotation.y = th + f * Math.PI; b.translateZ(.05); g.add(b); }
    if (def.night) for (let i = 14; i < N - 6; i += 15) {
      if (elev[i]) continue; const a = at(i, -(this.lim + .8)), b = at(i, this.lim + .8), hues = [0xff6b6b, 0xffd166, 0x5ff0c8, 0xff9ac0, 0xffa94d];
      for (const p of [a, b]) X.add(G.cyl, 0x2a1c4d, p[0], p[1] + 5, p[2], .4, 10, .4);
      for (let n = 0; n <= 8; n++) { const t = n / 8, sag = 9.6 - Math.sin(t * Math.PI) * 1.8; XG.add(G.ball, hues[(n + i) % 5], lerp(a[0], b[0], t), lerp(a[1], b[1], t) + sag, lerp(a[2], b[2], t), 1.1, 1.35, 1.1); }
    }
    for (const [b, m] of [[X, LIT], [XG, GLOW]]) if (b.p.length) g.add(new THREE.Mesh(b.geo(), m));

    /* sky */
    const sg = new THREE.SphereGeometry(900, 24, 14), sc = [], pa = sg.attributes.position, top = col(def.sky[0]), hor = col(def.sky[1]);
    for (let i = 0; i < pa.count; i++) { t.copy(hor).lerp(top, Math.pow(clamp(pa.getY(i) / 620, 0, 1), .7)); sc.push(t.r, t.g, t.b); }
    sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    this.sky = new THREE.Group(); this.sky.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
    const cl = new Batch();
    if (def.night) { cl.add(G.ball, 0xfff3cf, 330, 330, -560, 110); for (let i = 0; i < 260; i++) { const a = R() * 6.28, e = .25 + R() * 1.1; cl.add(G.gem, 0xffffff, Math.cos(a) * Math.cos(e) * 800, Math.sin(e) * 800, Math.sin(a) * Math.cos(e) * 800, 2 + R() * 4); } }
    else { cl.add(G.ball, 0xfff6d0, 380, 400, 520, 95); for (let i = 0; i < 16; i++) { const a = i * .393 + R() * .3, y = 130 + R() * 190, r = 620; for (let j = 0; j < 5; j++) cl.add(G.lowball, 0xffffff, Math.cos(a + (j - 2) * .045) * r, y + (j % 2) * 10, Math.sin(a + (j - 2) * .045) * r, 62 - Math.abs(j - 2) * 14, 30 - Math.abs(j - 2) * 6, 40); } }
    this.sky.add(new THREE.Mesh(cl.geo(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))); g.add(this.sky);
    this.sky.children.forEach(m => { m.frustumCulled = false; m.renderOrder = -1; });

    this.elev = elev;
  }
  animate(t) {
    const d = this.dummy || (this.dummy = new THREE.Object3D());
    for (const { o, list } of this.spin) { list.forEach((p, i) => { d.position.set(p[0], p[1], p[2]); d.rotation.set(0, p[3], 0); d.rotateZ(t * 1.6 + i); d.scale.setScalar(p[4]); d.updateMatrix(); o.setMatrixAt(i, d.matrix); }); o.instanceMatrix.needsUpdate = true; }
  }
}

// Little overhead drawing of a track, used by menus and the minimap.
function drawMap(cv, def, line, edge) {
  const c = trackCurve(def), pts = c.getSpacedPoints(160), w = cv.width, h = cv.height;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const pad = w * .1, k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (z1 - z0)), ox = w / 2 - (x0 + x1) / 2 * k, oz = h / 2 - (z0 + z1) / 2 * k;
  const g = cv.getContext('2d'); g.clearRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round';
  for (const [col, lw] of [[edge, w * .085], [line, w * .045]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x * k + ox, p.z * k + oz)); g.closePath(); g.stroke(); }
  g.fillStyle = '#ffc928'; g.beginPath(); g.arc(pts[0].x * k + ox, pts[0].z * k + oz, w * .035, 0, 7); g.fill();
  return { k, ox, oz };
}
