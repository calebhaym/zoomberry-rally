// Small helpers plus every 3D model in the game, built from simple shapes.

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

const LIT = new THREE.MeshLambertMaterial({ vertexColors: true });
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  ball: new THREE.SphereGeometry(.5, 14, 10),
  lowball: new THREE.IcosahedronGeometry(.5, 1),
  cyl: new THREE.CylinderGeometry(.5, .5, 1, 14),
  hex: new THREE.CylinderGeometry(.5, .5, 1, 7),
  taper: new THREE.CylinderGeometry(.35, .5, 1, 8),
  cone: new THREE.ConeGeometry(.5, 1, 8),
  pyr: new THREE.ConeGeometry(.7071, 1, 4),
  ring: new THREE.TorusGeometry(.5, .12, 6, 16),
  gem: new THREE.OctahedronGeometry(.5)
};

// Collects coloured shapes into a single mesh so the whole model costs one draw call.
class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(geo, color, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, flat = false) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    if (flat) g.computeVertexNormals();
    const P = g.attributes.position.array, N = g.attributes.normal.array, k = new THREE.Color(color);
    for (let i = 0; i < P.length; i++) { this.p.push(P[i]); this.n.push(N[i]); }
    for (let i = 0; i < P.length; i += 3) this.c.push(k.r, k.g, k.b);
    return this;
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

/* ---------- racers ---------- */

const INK = 0x2b0f1f;
function eyes(b, y, z, gap, r = .2, look = .06) {
  for (const s of [-1, 1]) {
    b.add(G.ball, 0xffffff, s * gap, y, z, r, r * 1.2, r * .8);
    b.add(G.ball, INK, s * gap * .92, y, z + r * .3 + look * .2, r * .52, r * .68, r * .5);
  }
}

const DRIVERS = {
  moss(b, c, d) {
    b.add(G.ball, c, 0, .35, 0, .95, .9, .8).add(G.ball, 0xe8f7b0, 0, .3, .16, .7, .7, .6);
    b.add(G.ball, c, 0, 1.05, .05, 1.2, .78, 1);
    for (const s of [-1, 1]) b.add(G.ball, c, s * .34, 1.45, .12, .42).add(G.ball, 0xffffff, s * .34, 1.48, .26, .3).add(G.ball, INK, s * .33, 1.48, .37, .15, .2, .12);
    b.add(G.box, 0x1f6b36, 0, .95, .53, .62, .05, .05);
    b.add(G.ring, d, 0, .68, 0, .8, .8, 1.4, Math.PI / 2);
  },
  juni(b, c, d) {
    b.add(G.ball, d, 0, .35, 0, .85, .95, .75);
    b.add(G.ball, c, 0, 1.12, 0, .95, .85, .85).add(G.cone, 0xfff1e0, 0, 1.0, .5, .5, .55, .42, Math.PI / 2).add(G.ball, INK, 0, 1.03, .78, .15);
    for (const s of [-1, 1]) b.add(G.cone, c, s * .3, 1.62, 0, .36, .58, .2, 0, 0, -s * .18).add(G.cone, INK, s * .33, 1.76, 0, .2, .3, .22, 0, 0, -s * .18);
    eyes(b, 1.2, .36, .2, .17);
    b.add(G.ball, c, 0, .6, -.75, .42, .95, .42, -.5).add(G.ball, 0xfff1e0, 0, 1.0, -.96, .3, .4, .3, -.5);
  },
  bolt(b, c, d) {
    b.add(G.box, c, 0, .38, 0, .78, .75, .62).add(G.ball, d, 0, .45, .32, .24);
    b.add(G.cyl, 0x8b98a8, 0, .82, 0, .3, .2, .3);
    b.add(G.box, 0xdfe8ef, 0, 1.2, 0, 1.0, .68, .74).add(G.box, 0x1b3a4b, 0, 1.2, .37, .8, .42, .06);
    for (const s of [-1, 1]) b.add(G.box, 0x9ff5d2, s * .2, 1.22, .41, .16, .22, .04).add(G.cyl, d, s * .54, 1.2, 0, .3, .14, .3, 0, 0, Math.PI / 2);
    b.add(G.cyl, 0x8b98a8, 0, 1.68, 0, .06, .35, .06).add(G.ball, 0xffd23f, 0, 1.9, 0, .22);
    b.add(G.ring, 0xffd23f, 0, .5, -.5, .5, .32, .6, 0, 0, 0);
  },
  clunk(b, c, d) {
    b.add(G.ball, d, 0, .35, 0, 1.0, .95, .85);
    b.add(G.cyl, 0x8f5f17, 0, .76, 0, .95, .14, .95).add(G.ball, c, 0, 1.2, 0, 1.12, 1.08, 1.08);
    b.add(G.cyl, 0x8f5f17, 0, 1.2, .45, .72, .16, .72, Math.PI / 2).add(G.ball, 0x9fe3ee, 0, 1.2, .46, .56, .56, .3);
    for (const s of [-1, 1]) b.add(G.cyl, 0x8f5f17, s * .52, 1.2, 0, .36, .14, .36, 0, 0, Math.PI / 2).add(G.ball, INK, s * .12, 1.22, .6, .1, .15, .08);
    b.add(G.taper, 0xb9c4cc, 0, .5, -.55, .42, .8, .42);
  },
  prick(b, c, d) {
    b.add(G.cyl, c, 0, .7, 0, .8, 1.25, .8).add(G.ball, c, 0, 1.32, 0, .8, .7, .8);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .2; b.add(G.box, 0x8fe0b4, Math.sin(a) * .4, .75, Math.cos(a) * .4, .05, 1.0, .05); }
    b.add(G.cyl, c, .55, .75, 0, .5, .26, .3, 0, 0, Math.PI / 2 - .2).add(G.ball, c, .74, .98, 0, .3, .55, .3);
    b.add(G.cyl, c, -.55, .9, 0, .5, .26, .3, 0, 0, Math.PI / 2 + .2).add(G.ball, c, -.74, 1.13, 0, .3, .5, .3);
    for (let i = 0; i < 5; i++) { const a = i * 1.257; b.add(G.ball, d, Math.sin(a) * .2, 1.72, Math.cos(a) * .2, .26, .14, .26); }
    b.add(G.ball, 0xffe066, 0, 1.78, 0, .18);
    eyes(b, 1.2, .37, .17, .18);
    for (const s of [-1, 1]) b.add(G.box, INK, s * .18, 1.38, .44, .22, .05, .05, 0, 0, s * .4);
  },
  waff(b, c, d) {
    b.add(G.ball, c, 0, .42, 0, 1.3, 1.15, 1.05);
    b.add(G.ball, c, 0, 1.15, .05, 1.1, .95, .95);
    for (const s of [-1, 1]) b.add(G.ball, 0xd9b08c, s * .2, 1.0, .46, .46, .36, .36).add(G.cone, 0xfffbe8, s * .19, .66, .56, .15, .52, .15, Math.PI);
    b.add(G.ball, INK, 0, 1.16, .56, .2, .14, .14);
    eyes(b, 1.36, .4, .24, .15);
    b.add(G.cyl, d, 0, 1.6, 0, .78, .18, .78).add(G.ball, d, 0, 1.66, 0, .7, .5, .7).add(G.ball, 0xffffff, 0, 1.95, 0, .24);
  },
  nimb(b, c, d) {
    b.add(G.ball, d, 0, .3, 0, .7, .6, .6);
    for (const [x, y, z, r] of [[0, 1.0, 0, 1.05], [-.45, .9, 0, .72], [.45, .9, 0, .72], [-.22, 1.38, -.05, .68], [.26, 1.32, -.05, .62], [0, .85, -.32, .7]]) b.add(G.ball, c, x, y, z, r);
    eyes(b, 1.05, .47, .2, .19);
    for (const s of [-1, 1]) b.add(G.box, 0x4a3f8f, s * .21, 1.22, .55, .26, .06, .06, 0, 0, s * .35).add(G.ball, 0xffb3cf, s * .4, .88, .42, .2, .13, .1);
    b.add(G.box, 0x4a3f8f, 0, .84, .53, .2, .05, .05);
  },
  orla(b, c, d) {
    b.add(G.ball, c, 0, .5, 0, .98, 1.15, .85).add(G.ball, 0xe9d8ff, 0, .42, .18, .7, .82, .6);
    b.add(G.ball, c, 0, 1.22, 0, 1.1, .85, .9);
    for (const s of [-1, 1]) {
      b.add(G.cone, c, s * .42, 1.68, 0, .26, .42, .2, 0, 0, -s * .35);
      b.add(G.ball, 0xe9d8ff, s * .24, 1.24, .32, .5, .5, .3).add(G.ball, d, s * .23, 1.25, .43, .32, .32, .16).add(G.ball, INK, s * .22, 1.25, .49, .16, .18, .1);
      b.add(G.ball, 0x523585, s * .52, .5, 0, .28, .8, .55);
    }
    b.add(G.cone, d, 0, 1.08, .5, .16, .24, .16, Math.PI * .8);
  }
};

const racerCache = {};
function racerGeos(r) {
  if (racerCache[r.id]) return racerCache[r.id];
  const k = new Batch(), dark = 0x33293a, i = RACERS.indexOf(r), c = r.c1 === 0xf4f7ff ? 0x9ad0ff : r.c1, d = r.c2;
  const heavy = r.wgt > 3 ? 1.12 : 1;
  k.add(G.box, dark, 0, .38, 0, 1.35 * heavy, .22, 2.7);
  k.add(G.ball, d, 0, .55, -.1, 1.75 * heavy, .62, 2.6);
  for (const s of [-1, 1]) {
    k.add(G.ball, c, s * .82 * heavy, .56, -.05, .5, .5, 1.5);
    k.add(G.cyl, 0xc9d2dc, s * .42, .78, -1.42, .24, .55, .24, Math.PI / 2 - .35).add(G.cyl, INK, s * .42, .88, -1.68, .16, .06, .16, Math.PI / 2 - .35);
    k.add(G.ball, 0xfff6c9, s * .38, .66, 1.5, .24, .24, .14);
  }
  if (i % 4 === 0) k.add(G.ball, c, 0, .6, 1.15, 1.2, .5, 1.1);
  if (i % 4 === 1) k.add(G.cone, c, 0, .58, 1.25, 1.15, 1.3, .5, Math.PI / 2);
  if (i % 4 === 2) k.add(G.box, c, 0, .58, 1.1, 1.15, .36, .9).add(G.box, d, 0, .78, 1.1, .3, .06, .92);
  if (i % 4 === 3) k.add(G.ball, c, 0, .62, 1.05, 1.3, .6, .9).add(G.cyl, d, 0, .56, 1.45, 1.5, .16, .3);
  k.add(G.box, dark, 0, .95, -.72, .95, .8, .16, -.15).add(G.box, c, 0, 1.38, -.78, .95, .14, .2, -.15);
  k.add(G.ring, INK, 0, 1.02, .62, .55, .55, .6, -.6);
  if (r.spd > 3) k.add(G.box, c, 0, 1.25, -1.45, 1.7, .08, .42, .12).add(G.box, dark, 0, 1.0, -1.42, .9, .45, .08);
  const drv = new Batch();
  DRIVERS[r.id](drv, r.c1, r.c2);
  const w = new Batch();
  w.add(G.cyl, 0x2a2430, 0, 0, 0, .74, .42, .74, 0, 0, Math.PI / 2).add(G.cyl, d, 0, 0, 0, .4, .45, .4, 0, 0, Math.PI / 2).add(G.box, 0xffffff, 0, 0, 0, .46, .3, .09);
  return racerCache[r.id] = { kart: k.geo(), drv: drv.geo(), wheel: w.geo(), heavy };
}

let blobTex;
function shadowMat() {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 6, 32, 32, 31);
    g.addColorStop(0, 'rgba(20,5,30,.55)'); g.addColorStop(1, 'rgba(20,5,30,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); blobTex = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

function makeKart(r, mat = LIT) {
  const g = racerGeos(r), root = new THREE.Group(), body = new THREE.Group();
  const kart = new THREE.Mesh(g.kart, mat), drv = new THREE.Mesh(g.drv, mat);
  drv.position.set(0, .62, -.2); kart.castShadow = drv.castShadow = true;
  body.add(kart, drv);
  const wheels = [];
  for (const [x, z] of [[-.88, .98], [.88, .98], [-.9, -.95], [.9, -.95]]) {
    const w = new THREE.Mesh(g.wheel, mat), h = new THREE.Group();
    const big = z < 0 ? 1.12 : .95; w.scale.setScalar(big);
    h.position.set(x * g.heavy, .37 * big, z); h.rotation.order = 'YXZ'; h.add(w); body.add(h); wheels.push(h);
  }
  root.add(body);
  return { root, body, drv, wheels };
}

/* ---------- pickups and hazards ---------- */

const PICK = (() => {
  const parcel = new Batch();
  parcel.add(G.box, 0xff5d8f, 0, 0, 0, 1.7).add(G.box, 0xffe066, 0, 0, 0, 1.76, 1.76, .36).add(G.box, 0xffe066, 0, 0, 0, .36, 1.76, 1.76);
  parcel.add(G.ring, 0xffe066, -.35, 1.05, 0, .7, .5, 1, 0, 0, .5).add(G.ring, 0xffe066, .35, 1.05, 0, .7, .5, 1, 0, 0, -.5);
  const berry = new Batch();
  for (const [x, y, z] of [[0, 0, 0], [-.22, .14, 0], [.22, .14, 0], [0, .16, .22], [0, .16, -.22], [0, .3, 0]]) berry.add(G.lowball, 0x7a1fd1, x, y, z, .5, .5, .5, 0, 0, 0, true);
  berry.add(G.cone, 0x57c84d, 0, .62, 0, .5, .24, .5, Math.PI);
  const blob = new Batch();
  blob.add(G.ball, 0x9b5de5, 0, .45, 0, 2.4, 1.3, 2.4).add(G.ball, 0xb98af0, .1, .95, 0, 1.4, 1.0, 1.4).add(G.ball, 0xe3ccff, -.3, 1.25, .35, .4, .25, .3);
  eyes(blob, 1.0, .72, .3, .32);
  const gum = new Batch();
  gum.add(G.ball, 0x19b5a5, 0, 0, 0, 1.9).add(G.ring, 0xffffff, 0, 0, 0, 1.75, 1.75, 1.2).add(G.ring, 0xffffff, 0, 0, 0, 1.75, 1.75, 1.2, Math.PI / 2);
  const buzz = new Batch();
  buzz.add(G.ball, 0xffc928, 0, 0, 0, 1.0, .95, 1.5).add(G.cyl, INK, 0, 0, .1, 1.02, .2, .98, Math.PI / 2).add(G.cyl, INK, 0, 0, -.32, .94, .18, .9, Math.PI / 2);
  buzz.add(G.cone, 0xb0b7c3, 0, 0, -.9, .2, .5, .2, -Math.PI / 2).add(G.ball, 0xd8f3ff, -.6, .55, 0, 1.0, .1, .55, 0, 0, -.5).add(G.ball, 0xd8f3ff, .6, .55, 0, 1.0, .1, .55, 0, 0, .5);
  eyes(buzz, .15, .62, .24, .26);
  const kite = new Batch();
  kite.add(G.gem, 0x3a86ff, 0, 0, 0, 3.4, .25, 4.2, .35).add(G.box, 0xffc928, 0, .08, 0, 3.2, .1, .16, .35).add(G.box, 0xffc928, 0, .08, 0, .16, .1, 4, .35);
  return { parcel: parcel.geo(), berry: berry.geo(), blob: blob.geo(), gum: gum.geo(), buzz: buzz.geo(), kite: kite.geo() };
})();

/* ---------- scenery ---------- */

const PROPS = {
  orange() { const b = new Batch(); b.add(G.taper, 0x8a5a3a, 0, 1.6, 0, .9, 3.4, .9);
    for (const [x, y, z, r] of [[0, 5, 0, 5], [-1.6, 4.2, .4, 3.2], [1.5, 4.3, -.6, 3.4], [.3, 4, 1.6, 3]]) b.add(G.lowball, 0x4c9f38, x, y, z, r, r * .85, r, 0, x, 0, true);
    for (let i = 0; i < 12; i++) { const a = i * 2.4, y = 3.4 + (i % 4) * .9, r = 2.45 - Math.abs(y - 4.6) * .35; b.add(G.lowball, 0xff9a1f, Math.sin(a) * r, y, Math.cos(a) * r, .7); } return { lit: b.geo() }; },
  palm() { const b = new Batch(); for (let i = 0; i < 6; i++) b.add(G.taper, i % 2 ? 0xa8764a : 0x94643c, i * i * .06, i * 1.5 + .7, 0, .9 - i * .06, 1.6, .9 - i * .06, 0, 0, -i * .05);
    for (let i = 0; i < 8; i++) { const a = i * .785; b.add(G.cone, i % 2 ? 0x3f9b4b : 0x56b84f, 1.6 + Math.sin(a) * 1.7, 9.1 - (i % 2) * .4, Math.cos(a) * 1.7, 1.1, 4, .25, Math.PI / 2 + .35, a, 0, true); }
    b.add(G.ball, 0x6e4426, 1.9, 8.6, .4, .7).add(G.ball, 0x6e4426, 1.3, 8.6, -.4, .7); return { lit: b.geo() }; },
  hut() { const b = new Batch(); for (let i = 0; i < 6; i++) b.add(G.box, i % 2 ? 0xffffff : 0x2ec4b6, -2.5 + i, 2, 0, 1, 4, 4);
    b.add(G.pyr, 0xff6b57, 0, 5.1, 0, 5.4, 2.4, 4.4, 0, Math.PI / 4, 0, true).add(G.box, 0x6b3f2a, 0, 1.4, 2.05, 1.4, 2.8, .1); return { lit: b.geo() }; },
  boat() { const b = new Batch(); b.add(G.ball, 0xffffff, 0, .2, 0, 3, 2.2, 9).add(G.box, 0xff5d5d, 0, 1.0, 0, 2.5, .25, 7).add(G.cyl, 0x8a5a3a, 0, 5, .5, .22, 9, .22);
    b.add(G.cone, 0xfff3d6, 0, 5.4, -1.3, .25, 7, 4.2, 0, 0, 0, true).add(G.cone, 0xffb347, 0, 4.4, 1.8, .22, 5, 2.4, 0, 0, 0, true); return { lit: b.geo() }; },
  lighthouse() { const b = new Batch(), g = new Batch(); for (let i = 0; i < 6; i++) b.add(G.cyl, i % 2 ? 0xffffff : 0xe8453c, 0, 2.5 + i * 5, 0, 9 - i * .8, 5, 9 - i * .8);
    b.add(G.cyl, 0x3a3142, 0, 30.4, 0, 7, .8, 7).add(G.cone, 0xe8453c, 0, 36.5, 0, 5.5, 4, 5.5).add(G.lowball, 0x9a8a80, 0, 0, 0, 17, 6, 17, 0, 0, 0, true); g.add(G.cyl, 0xfff0a0, 0, 32.6, 0, 3.8, 4, 3.8); return { lit: b.geo(), glow: g.geo() }; },
  pine() { const b = new Batch(); b.add(G.cyl, 0x6b4630, 0, 1, 0, .9, 2.4, .9);
    for (let i = 0; i < 4; i++) { const w = 5.4 - i * 1.15, y = 3 + i * 1.9; b.add(G.cone, i % 2 ? 0x2f7a62 : 0x276b57, 0, y, 0, w, 3, w, 0, i, 0, true).add(G.cone, 0xffffff, 0, y + .75, 0, w * .62, 1.7, w * .62, 0, i, 0, true); } return { lit: b.geo() }; },
  cabin() { const b = new Batch(), g = new Batch(); for (let i = 0; i < 6; i++) b.add(G.cyl, i % 2 ? 0x9a5b3c : 0x87492d, 0, .5 + i * .8, 0, .9, 8, 6.4, 0, 0, Math.PI / 2);
    b.add(G.box, 0xffffff, 0, 6.2, 1.9, 9.4, .7, 5, .65).add(G.box, 0xf0f5ff, 0, 6.2, -1.9, 9.4, .7, 5, -.65).add(G.box, 0x8a7d86, 2.6, 7.4, -1, 1.2, 3.4, 1.2);
    g.add(G.box, 0xffd977, -1.9, 2.7, 3.25, 1.5, 1.4, .15).add(G.box, 0xffd977, 1.9, 2.7, 3.25, 1.5, 1.4, .15); b.add(G.box, 0x4d2a1b, 0, 1.7, 3.25, 1.4, 3, .15); return { lit: b.geo(), glow: g.geo() }; },
  crystal() { const b = new Batch(); for (const [x, z, h, r, t] of [[0, 0, 7, 0, 2.2], [1.4, .4, 4.6, -.35, 1.6], [-1.3, .5, 4, .4, 1.5], [.2, -1.2, 3.4, .1, 1.4]]) b.add(G.gem, x ? 0x9fdcff : 0x6cc3f7, x, h * .35, z, t, h, t, 0, x, r, true); return { lit: b.geo() }; },
  rock(c = 0x9aa3b5) { const b = new Batch(); b.add(G.lowball, c, 0, .6, 0, 4, 3, 3.4, .4, 0, .2, true).add(G.lowball, c, 1.8, .3, .8, 2.2, 1.8, 2, 0, 1, 0, true); return { lit: b.geo() }; },
  mesa() { const b = new Batch(); const cs = [0xb4552f, 0xd9824a, 0xc4633a, 0xe8a266, 0xb4552f]; let y = 0; cs.forEach((c, i) => { const h = [7, 4, 8, 3, 6][i]; b.add(G.hex, c, 0, y + h / 2, 0, 26 - i * 2.4, h + .1, 22 - i * 2, 0, i * .18, 0, true); y += h; }); return { lit: b.geo() }; },
  cactus() { const b = new Batch(), c = 0x3f8f5b; b.add(G.cyl, c, 0, 2.6, 0, 1.2, 5.2, 1.2).add(G.ball, c, 0, 5.2, 0, 1.2).add(G.cyl, c, 1.1, 2.7, 0, .8, 1.6, .8, 0, 0, Math.PI / 2).add(G.cyl, c, 1.8, 3.7, 0, .8, 2, .8).add(G.ball, c, 1.8, 4.7, 0, .8).add(G.ball, c, 1.8, 2.7, 0, .8);
    b.add(G.cyl, c, -1, 2, 0, .7, 1.4, .7, 0, 0, Math.PI / 2).add(G.cyl, c, -1.6, 2.7, 0, .7, 1.5, .7).add(G.ball, c, -1.6, 3.4, 0, .7).add(G.ball, 0xff7fa8, 0, 5.8, 0, .6); return { lit: b.geo() }; },
  cog() { const b = new Batch(); b.add(G.cyl, 0xc77a3a, 0, 4, 0, 8, 1.2, 8, Math.PI / 2).add(G.cyl, 0x1f8a8a, 0, 4, 0, 3, 1.5, 3, Math.PI / 2); for (let i = 0; i < 10; i++) { const a = i * .628; b.add(G.box, 0xa8602a, Math.sin(a) * 4.3, 4 + Math.cos(a) * 4.3, 0, 1.4, 1.6, 1.2, 0, 0, -a); } return { lit: b.geo() }; },
  mill() { const b = new Batch(); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(G.box, 0x7d4a30, x * 1.1, 7, z * 1.1, .4, 14, .4, z * -.07, 0, x * .07); b.add(G.box, 0x1f8a8a, 0, 14.2, -.4, 1.6, 1.6, 3).add(G.box, 0x9a5b3c, 0, 5, 0, 2.9, .3, 2.9).add(G.box, 0x9a5b3c, 0, 9.5, 0, 2.3, .3, 2.3); return { lit: b.geo() }; },
  blades() { const b = new Batch(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; b.add(G.box, i % 2 ? 0xffe2b8 : 0xc77a3a, Math.sin(a) * 2.6, Math.cos(a) * 2.6, 0, 1.1, 3.6, .15, 0, .3, -a); } b.add(G.ball, 0x1f8a8a, 0, 0, 0, 1.2); return { lit: b.geo() }; },
  shop(h = 14, c = 0x5a3f8c, w = 0xffc766) { const b = new Batch(), g = new Batch(); b.add(G.box, c, 0, h / 2, 0, 11, h, 10).add(G.box, 0x2a1c4d, 0, h + .3, 0, 12, .8, 11).add(G.pyr, 0xb13a5e, 0, h + 2.4, 0, 12, 3.6, 11, 0, Math.PI / 4, 0, true);
    for (let y = 3; y < h - 1; y += 3.4) for (let s = -1; s <= 1; s++) for (const z of [-1, 1]) if ((y * 7 + s * 3 + z * 5 | 0) % 4) { g.add(G.box, w, s * 3.3, y, z * 5.02, 1.7, 1.9, .12); g.add(G.box, w, z * 5.52, y, s * 3, .12, 1.9, 1.7); } return { lit: b.geo(), glow: g.geo() }; },
  stall() { const b = new Batch(), g = new Batch(); b.add(G.box, 0x8a4b3a, 0, 1, 0, 5, 2, 2.6); for (const x of [-2.3, 2.3]) b.add(G.box, 0x5b2f3a, x, 2.4, 1.2, .25, 4.8, .25).add(G.box, 0x5b2f3a, x, 2.4, -1.2, .25, 4.8, .25);
    for (let i = 0; i < 6; i++) b.add(G.box, i % 2 ? 0xfff1e0 : 0x19a7a0, -2.5 + i, 5, .2, 1, .25, 4, .22); for (let i = 0; i < 5; i++) b.add(G.ball, [0xff8a1f, 0x8fd14f, 0xff5d8f, 0xffd23f, 0xb06cff][i], -1.8 + i * .9, 2.3, .3, .8);
    for (const x of [-2, 0, 2]) g.add(G.ball, 0xffb347, x, 4, 2, .7, .9, .7); return { lit: b.geo(), glow: g.geo() }; },
  lamp() { const b = new Batch(), g = new Batch(); b.add(G.cyl, 0x2a1c4d, 0, 3, 0, .3, 6, .3).add(G.box, 0x2a1c4d, 0, 6, 0, 2.4, .2, .2); g.add(G.ball, 0xff6b6b, -1, 5.2, 0, 1, 1.2, 1).add(G.ball, 0xffd166, 1, 5.2, 0, 1, 1.2, 1); return { lit: b.geo(), glow: g.geo() }; }
};
