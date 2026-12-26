// Zoomberry Rally: racers, items and tracks. Tweak numbers here to rebalance the game.

const RACERS = [
  { id: 'moss',   name: 'Moss',    tag: 'Pond-hopping frog',      c1: 0x3fae5a, c2: 0xffd23f, spd: 3, acc: 3, han: 4, wgt: 2 },
  { id: 'juni',   name: 'Juniper', tag: 'Quick-witted fox',       c1: 0xef6c2f, c2: 0x2d3e6b, spd: 3, acc: 4, han: 3, wgt: 2 },
  { id: 'bolt',   name: 'Tinbit',  tag: 'Wind-up robot',          c1: 0x4fb3d9, c2: 0xf25c54, spd: 4, acc: 2, han: 3, wgt: 3 },
  { id: 'clunk',  name: 'Clunk',   tag: 'Deep-sea diver',         c1: 0xc98a2b, c2: 0x1f7a8c, spd: 4, acc: 2, han: 2, wgt: 4 },
  { id: 'prick',  name: 'Prickle', tag: 'Cactus with a grudge',   c1: 0x2f8f6b, c2: 0xff6fa3, spd: 2, acc: 4, han: 4, wgt: 2 },
  { id: 'waff',   name: 'Waffles', tag: 'Unstoppable walrus',     c1: 0x8a5a44, c2: 0x7bdff2, spd: 5, acc: 1, han: 1, wgt: 5 },
  { id: 'nimb',   name: 'Nimbus',  tag: 'Tiny grumpy cloud',      c1: 0xf4f7ff, c2: 0x7a5cff, spd: 1, acc: 5, han: 5, wgt: 1 },
  { id: 'orla',   name: 'Orla',    tag: 'Night-shift owl',        c1: 0x6d4aa8, c2: 0xffb347, spd: 4, acc: 3, han: 2, wgt: 3 }
];

const ITEMS = {
  fizz:   { name: 'Fizz pop',      about: 'A shaken soda. One big burst of speed.' },
  fizz3:  { name: 'Triple fizz',   about: 'Three fizz pops to use whenever you like.' },
  blob:   { name: 'Jelly blob',    about: 'Drops behind you. Anyone who drives into it spins out.' },
  gum:    { name: 'Gumball',       about: 'Rolls straight ahead and bounces off the fences.' },
  buzz:   { name: 'Buzzer',        about: 'A wind-up bee that chases the racer in front of you.' },
  bubble: { name: 'Bubble',        about: 'Pops to block one hit.' },
  horn:   { name: 'Big horn',      about: 'A blast that spins out everyone close to you.' },
  kite:   { name: 'Storm kite',    about: 'Drags you up the track at top speed. For racers far behind.' }
};
// Chance weights by how far back you are: [front, middle, back]
const ITEM_ODDS = {
  fizz: [2, 4, 2], fizz3: [0, 2, 4], blob: [5, 2, 0], gum: [3, 3, 1],
  buzz: [0, 4, 3], bubble: [4, 2, 1], horn: [1, 2, 2], kite: [0, 0, 3]
};

const ICON = (() => {
  const w = s => `<svg viewBox="0 0 48 48" aria-hidden="true">${s}</svg>`;
  const bottle = (x, r = 0, k = 1) => `<g transform="translate(${x} 24) rotate(${r}) scale(${k})"><path d="M-4-19h8v8c0 4 6 5 6 12v14q0 4-4 4H-6q-4 0-4-4V1c0-7 6-8 6-12z" fill="#ff5d8f"/><path d="M-10 4h20v8h-20z" fill="#fff"/><path d="M-5-22H5v5H-5z" fill="#ffd23f"/><path d="M-7 0q0-5 3-7v24h-3z" fill="#ffa9c4"/></g>`;
  return {
    fizz: w(bottle(24, 14)),
    fizz3: w(bottle(12, -12, .72) + bottle(36, 12, .72) + bottle(24, 0, .85)),
    blob: w('<path d="M5 38q-2-9 7-11 0-15 13-16 12 0 13 14 8 3 6 13-2 4-8 4H12q-6 0-7-4z" fill="#9b5de5"/><path d="M17 22q2-6 7-6" stroke="#e3ccff" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="20" cy="30" r="2.6" fill="#2b0f1f"/><circle cx="31" cy="30" r="2.6" fill="#2b0f1f"/>'),
    gum: w('<circle cx="26" cy="25" r="16" fill="#19b5a5"/><path d="M14 15q24 2 27 16M12 29q14 1 18 11" stroke="#fff" stroke-width="4" fill="none"/><path d="M2 18h7M1 26h6M3 34h6" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'),
    buzz: w('<ellipse cx="17" cy="14" rx="7" ry="11" fill="#d8f3ff" transform="rotate(-25 17 14)"/><ellipse cx="29" cy="13" rx="7" ry="11" fill="#d8f3ff" transform="rotate(20 29 13)"/><ellipse cx="24" cy="29" rx="17" ry="12" fill="#ffc928"/><path d="M19 18v22M27 17v24" stroke="#2b0f1f" stroke-width="5"/><circle cx="36" cy="26" r="2.6" fill="#2b0f1f"/><path d="M7 29H1M1 24v10" stroke="#b0b7c3" stroke-width="4"/>'),
    bubble: w('<circle cx="24" cy="24" r="19" fill="#7bdff2" fill-opacity=".55" stroke="#fff" stroke-width="3"/><path d="M12 22q2-9 11-11" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="33" cy="33" r="3" fill="#fff"/>'),
    horn: w('<path d="M8 19h9L36 7v34L17 29H8z" fill="#f25c54"/><path d="M17 19v10M12 30l3 11h6l-3-11" stroke="#8d1f33" stroke-width="3" fill="#8d1f33"/><path d="M41 15q5 9 0 18" stroke="#ffc928" stroke-width="4" stroke-linecap="round" fill="none"/>'),
    kite: w('<path d="M28 3l15 17-19 14L13 14z" fill="#3a86ff"/><path d="M28 3l-4 31L13 14zM13 14l30 6" fill="#ffc928" stroke="#fff" stroke-width="2"/><path d="M24 34q-9 1-7 6t-10 5" stroke="#ff5d8f" stroke-width="3" fill="none"/>')
  };
})();

// Track points are [x, z, height]. They are joined by a smooth closed curve; racing starts at the first point.
const TRACKS = [
  {
    id: 'bay', name: 'Marmalade Bay', blurb: 'Wide seaside bends through the orange groves', scale: 1.28, hw: 9,
    pts: [[-20,122,0],[40,120,0],[100,106,1],[140,60,5],[125,2,9],[72,-25,8],[55,-75,4],[92,-122,1],[60,-168,0],[-20,-165,0],[-75,-120,3],[-65,-55,8],[-108,-10,9],[-150,45,5],[-125,102,1],[-75,121,0]],
    sky: [0x3aa7e8, 0xffe2b0], fog: [0xffe2b0, 130, 560], sun: 0xfff0cc, hemi: [0xdff3ff, 0xd9a45c, .72], sunI: .62,
    road: 0x8b7f8f, dash: 0xfff3d6, kerb: [0xff8a1f, 0xffffff], verge: 0x9acb4a, ground: [0xf2d38b, 0x8cc63f, 0x5fa83a], fence: [0xffffff, 0xff8a1f],
    water: { y: -5, color: 0x1fa6c9 },
    hill: (x, z) => { const t = Math.min(1, Math.max(0, (z - 120) / 90)); return (6 + 9 * Math.sin(x * .016 + 1) * Math.cos(z * .019)) * (1 - t) - 14 * t; },
    parcels: [.13, .42, .72], berries: [.05, .22, .33, .53, .63, .86], pads: [[.29, 0], [.58, 3], [.9, -3]], ramps: [.485], ice: [],
    music: { bpm: 132, root: 60, scale: [0,2,4,5,7,9,11], chords: [0,5,3,4], lead: [4,-1,2,4,-1,6,5,-1,4,-1,1,2,-1,4,-1,-1, 7,-1,5,7,-1,4,2,-1,5,-1,4,1,-1,2,-1,-1], wave: 'square' }
  },
  {
    id: 'frost', name: 'Frostpine Pass', blurb: 'Climb the switchbacks, then slide across the ice', scale: 1.3, hw: 8.5,
    pts: [[-40,134,0],[30,134,1],[92,122,4],[133,80,9],[108,32,14],[42,25,18],[4,-15,22],[45,-56,25],[112,-62,23],[142,-110,18],[95,-155,13],[15,-152,11],[-60,-165,8],[-125,-130,6],[-128,-70,6],[-76,-28,7],[-88,32,5],[-148,70,3],[-122,122,0]],
    sky: [0x5b8fd6, 0xf3f0ff], fog: [0xe9efff, 100, 480], sun: 0xfff4e6, hemi: [0xf0f6ff, 0x9fb6dd, .74], sunI: .5,
    road: 0x7486a6, dash: 0xffffff, kerb: [0x2f6fde, 0xffffff], verge: 0xeaf2ff, ground: [0xdfeaff, 0xf6faff, 0xffffff], fence: [0x9a5b3c, 0xb8704a],
    hill: (x, z) => 14 + 13 * Math.sin(x * .02 + 2) * Math.cos(z * .017 + 1) + 5 * Math.sin(x * .05 + z * .04),
    parcels: [.1, .37, .66, .88], berries: [.04, .2, .3, .47, .8], pads: [[.24, 0], [.72, -2]], ramps: [.545], ice: [[.6, .69]], snow: true,
    music: { bpm: 124, root: 57, scale: [0,2,3,5,7,9,10], chords: [0,3,6,4], lead: [0,-1,4,-1,3,2,-1,4,-1,-1,6,-1,4,-1,2,-1, 1,-1,3,-1,5,4,-1,3,-1,-1,2,-1,1,-1,0,-1], wave: 'triangle' }
  },
  {
    id: 'canyon', name: 'Copper Canyon', blurb: 'A figure-eight that jumps over its own bridge', scale: 1.3, hw: 9,
    pts: [[-70,0,0],[0,0,0],[80,-2,0],[143,-25,1],[164,-83,5],[122,-130,9],[52,-127,13],[4,-82,16],[0,0,17],[0,78,15],[-30,132,10],[-95,150,6],[-160,124,3],[-190,64,1],[-150,10,0]],
    sky: [0x2d8fb8, 0xffc48a], fog: [0xffc48a, 140, 560], sun: 0xffe3b8, hemi: [0xffe9d0, 0xb5532e, .7], sunI: .66,
    road: 0xa8674a, dash: 0xffd9a0, kerb: [0x1f8a8a, 0xffe2b8], verge: 0xdd8a4d, ground: [0xe39a58, 0xcf7440, 0xb4552f], fence: [0x6e3b26, 0x1f8a8a],
    hill: (x, z) => 9 + 11 * Math.sin(x * .019) * Math.sin(z * .021 + 1) + 3 * Math.sin(x * .06 - z * .05),
    parcels: [.09, .36, .68, .87], berries: [.04, .17, .29, .46, .78], pads: [[.2, 0], [.505, 0], [.82, 3]], ramps: [.6], ice: [],
    music: { bpm: 138, root: 55, scale: [0,1,4,5,7,8,10], chords: [0,1,3,0], lead: [0,2,-1,4,-1,3,2,-1,1,-1,2,-1,0,-1,-1,-1, 4,-1,5,4,-1,3,-1,2,3,-1,2,1,-1,0,-1,-1], wave: 'sawtooth' }
  },
  {
    id: 'lantern', name: 'Lantern Market', blurb: 'Tight midnight corners between the food stalls', scale: 1.3, hw: 8.5,
    pts: [[10,130,0],[70,128,0],[128,106,1],[148,50,4],[110,8,6],[52,-2,6],[24,-46,4],[60,-92,2],[125,-100,2],[152,-148,3],[102,-190,5],[10,-186,7],[-58,-158,8],[-76,-96,6],[-42,-42,3],[-62,14,2],[-128,24,1],[-158,78,0],[-112,125,0],[-50,131,0]],
    sky: [0x120b3a, 0x7a2f7d], fog: [0x4a2261, 90, 460], sun: 0xb9b4ff, hemi: [0x9a8cff, 0x5a2a55, .85], sunI: .42, night: true,
    road: 0x4a4470, dash: 0xffd166, kerb: [0xff4f79, 0xffd166], verge: 0x3a3568, ground: [0x2c2858, 0x332c63, 0x3d3470], fence: [0xd63a5e, 0x8c2348],
    water: { y: -3.5, color: 0x24408f },
    hill: (x, z) => 1 + 5 * Math.sin(x * .022 + 3) * Math.cos(z * .02) - 7 * Math.min(1, Math.max(0, (Math.hypot(x, z) - 230) / 60)),
    parcels: [.12, .34, .57, .83], berries: [.05, .22, .43, .68, .92], pads: [[.09, 0], [.5, 0], [.79, 2]], ramps: [.555], ice: [],
    music: { bpm: 128, root: 62, scale: [0,2,3,5,7,8,10], chords: [0,5,2,6], lead: [0,-1,-1,2,4,-1,3,-1,2,-1,4,-1,6,-1,4,-1, 5,-1,-1,4,2,-1,3,-1,1,-1,3,-1,2,-1,-1,-1], wave: 'square' }
  }
];

const SPEEDS = [
  { id: 'breezy',  name: 'Breezy',  k: .84, ai: .9,   note: 'Relaxed rivals' },
  { id: 'brisk',   name: 'Brisk',   k: 1,   ai: .965, note: 'A fair fight' },
  { id: 'blazing', name: 'Blazing', k: 1.15, ai: 1.0, note: 'Fast and ruthless' }
];
const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
const LAPS = 3;
