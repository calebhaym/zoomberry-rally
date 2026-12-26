// Menus, controls, heads-up display and the main loop.
{
const $ = id => document.getElementById(id), qa = (s, r = document) => [...r.querySelectorAll(s)];
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('zoomberry.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('zoomberry.' + k, JSON.stringify(v)); } catch (e) {} } };
const TOUCH = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const cfg = Object.assign({ mode: 'gp', players: 1, speed: 'brisk', picks: ['moss', 'juni'], track: 'bay' }, store.get('cfg', {}));
if (TOUCH) cfg.players = 1;
const ord = n => n + (n > 3 ? 'th' : ['', 'st', 'nd', 'rd'][n]);
const clock = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 9.995 ? '0' : '') + s.toFixed(2); };
const racer = id => RACERS.find(r => r.id === id), hex = n => '#' + n.toString(16).padStart(6, '0');

let renderer, race = null, paused = false, screen = 'title', gp = null, face = {}, pr = 1, hudEls = [], endT = -1, slow = 0;

/* ---------- renderer and portraits ---------- */
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (e) { $('load').textContent = 'This browser has 3D graphics turned off, so the race can\'t start.'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
function portraits() {
  renderer.setPixelRatio(1); renderer.setSize(300, 260, false); renderer.setClearColor(0, 0);
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(30, 300 / 260, .1, 50); s.add(new THREE.HemisphereLight(0xffffff, 0xb08a9a, .8)); const d = new THREE.DirectionalLight(0xfff3dd, .55); d.position.set(3, 6, 6); s.add(d);
  c.position.set(3.6, 3.1, 6.6); c.lookAt(0, 1.12, .1);
  for (const r of RACERS) { const k = makeKart(r).root; s.add(k); renderer.render(s, c); face[r.id] = renderer.domElement.toDataURL('image/png'); s.remove(k); }
}
function size() { pr = Math.min(window.devicePixelRatio || 1, TOUCH ? 1.75 : 2) * (1 - slow * .22); renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); layout(); }

/* ---------- screens ---------- */
function show(id) {
  screen = id; qa('.screen').forEach(s => s.classList.toggle('on', s.id === id)); const s = $(id);
  if (s) { s.scrollTop = 0; if (!TOUCH) { const b = s.querySelector('button.go') || s.querySelector('button'); b && b.focus({ preventScroll: true }); } }
  $('touch').hidden = !(TOUCH && !id); $('pauseBtn').hidden = !!id; $('huds').hidden = !!id && id !== 'pause';
}
function demo() { swap(new Race({ track: TRACKS[Math.random() * 4 | 0].id, players: [], speed: 'brisk', mode: 'demo', grid: RACERS.map(r => r.id), quality: { shadows: !TOUCH } })); hudEls = []; $('huds').innerHTML = ''; Sound.engine(0); Sound.music(race.def.music); }
function swap(r) { if (race) race.dispose(); race = r; paused = false; endT = -1; }
function save() { store.set('cfg', cfg); }

let picking = 0;
function drawPick() {
  $('pickTitle').textContent = cfg.players === 2 ? `Player ${picking + 1}, choose your racer` : 'Choose your racer';
  $('racers').innerHTML = RACERS.map(r => { const a = cfg.picks[0] === r.id && (cfg.players === 1 || picking > 0 || cfg.picks[0] === r.id), b = cfg.players === 2 && picking === 1 && cfg.picks[1] === r.id; return `<button id="r-${r.id}" data-r="${r.id}" style="--c:${hex(new THREE.Color(r.c1 === 0xf4f7ff ? 0x9ad0ff : r.c1).lerp(new THREE.Color(0xffffff), .45).getHex())}" class="${a ? 'on' : ''} ${b ? 'on2' : ''}">${cfg.players === 2 && a ? '<em>P1</em>' : ''}${b ? '<em class="p2">P2</em>' : ''}<img alt="" src="${face[r.id]}"><b>${r.name}</b></button>`; }).join('');
  const r = racer(cfg.picks[picking]); $('stats').innerHTML = `<p><b>${r.name}</b>: ${r.tag}</p>` + [['Speed', r.spd], ['Pickup', r.acc], ['Handling', r.han], ['Weight', r.wgt]].map(([n, v]) => `<span>${n}<i style="--w:${v * 20}%"></i></span>`).join('');
  $('segSpeed').hidden = cfg.mode === 'trial'; $('segSpeed').innerHTML = SPEEDS.map(s => `<button data-v="${s.id}" title="${s.note}" class="${s.id === cfg.speed ? 'on' : ''}">${s.name}</button>`).join('');
  $('pickGo').textContent = cfg.players === 2 && !picking ? 'Player 2' : cfg.mode === 'gp' ? 'Start Grand Prix' : 'Choose track';
}
$('racers').onclick = e => { const b = e.target.closest('button'); if (!b) return; const id = b.dataset.r; if (picking === 1 && id === cfg.picks[0]) return; cfg.picks[picking] = id; Sound.play('click'); drawPick(); $('r-' + id).focus(); };
$('segSpeed').onclick = e => { if (e.target.dataset.v) { cfg.speed = e.target.dataset.v; drawPick(); } };
$('pickGo').onclick = () => {
  if (cfg.players === 2 && !picking) { picking = 1; if (cfg.picks[1] === cfg.picks[0]) cfg.picks[1] = RACERS.find(r => r.id !== cfg.picks[0]).id; drawPick(); return; }
  save(); if (cfg.mode === 'gp') { gp = { i: 0, pts: {}, grid: null }; RACERS.forEach(r => gp.pts[r.id] = 0); cfg.track = TRACKS[0].id; launch(); } else { drawTracks(); show('tracks'); }
};
function drawTracks() {
  const best = store.get('best', {});
  $('trackList').innerHTML = TRACKS.map(t => `<button data-t="${t.id}" id="t-${t.id}" style="--a:${hex(t.sky[0])};--z:${hex(t.sky[1])}"><canvas width="300" height="260"></canvas><b>${t.name}</b><small>${t.blurb}</small>${cfg.mode === 'trial' ? `<u>${best[t.id] ? 'Best lap ' + clock(best[t.id].time) : 'No best lap yet'}</u>` : ''}</button>`).join('');
  qa('#trackList canvas').forEach((c, i) => drawMap(c, TRACKS[i], '#ffffff', '#2b0f1f'));
}
$('trackList').onclick = e => { const b = e.target.closest('button'); if (b) { cfg.track = b.dataset.t; save(); launch(); } };
qa('nav button[data-mode]').forEach(b => b.onclick = () => { Sound.start(); Sound.play('click'); cfg.mode = b.dataset.mode; if (cfg.mode === 'trial') cfg.players = 1; picking = 0; seg(); drawPick(); show('pick'); });
qa('.back').forEach(b => b.onclick = () => { if (b.dataset.to === 'title' && screen === 'pick' && picking) { picking = 0; drawPick(); return; } picking = 0; if (b.dataset.to === 'pick') drawPick(); show(b.dataset.to); });
function seg() { qa('#segPlayers button').forEach(b => b.classList.toggle('on', +b.dataset.v === cfg.players)); }
$('segPlayers').onclick = e => { if (e.target.dataset.v) { cfg.players = +e.target.dataset.v; seg(); save(); } }; $('segPlayers').hidden = TOUCH;
function setMute(m) { Sound.start(); Sound.mute(m); store.set('mute', m); for (const i of ['muteBtn', 'pMute']) $(i).textContent = m ? 'Sound off' : 'Sound on'; }
$('muteBtn').onclick = $('pMute').onclick = () => setMute(!Sound.muted);
$('helpBtn').onclick = () => show('help');
$('keys').innerHTML = (TOUCH ? [['Steer', 'Left and right arrows'], ['Go', 'Hold Gas'], ['Drift and hop', 'Hold Drift (it keeps the gas on)'], ['Use item', 'Tap the item'], ['Slow down', 'Hold Brake']] : [['', 'Solo', 'Player 1', 'Player 2'], ['Drive', 'Arrows or WASD', 'WASD', 'Arrows'], ['Drift and hop', 'Space', 'Space', 'Period or numpad 0'], ['Use item', 'E or Enter', 'E', 'Slash or Enter'], ['Pause', 'Esc', 'Esc', 'Esc']]).map((r, i) => `<tr>${r.map((c, j) => j && !(i === 0 && !TOUCH) ? `<td>${c}</td>` : `<th>${c}</th>`).join('')}</tr>`).join('');
$('itemList').innerHTML = Object.entries(ITEMS).map(([id, t]) => `<div>${ICON[id]}<span><b>${t.name}</b>${t.about}</span></div>`).join('');

/* ---------- starting and ending races ---------- */
function build(o, then) { // an online race: builds the world, then waits for everyone else before counting down
  Sound.start(); document.activeElement && document.activeElement.blur(); gp = null; $('load').textContent = TRACKS.find(t => t.id === o.track).name; $('load').hidden = false;
  setTimeout(() => { if (!Online.room) return; swap(new Race(Object.assign(o, { mode: 'race', quality: { shadows: !TOUCH }, onEvent: event }))); race.hold = true; buildHud(); show(''); layout(); clearKeys(); Sound.hush(); Sound.engine(1); Sound.music(null); last = performance.now(); then(); }, 40);
}
function launch() {
  Sound.start(); document.activeElement && document.activeElement.blur(); $('load').textContent = TRACKS.find(t => t.id === cfg.track).name; $('load').hidden = false;
  setTimeout(() => {
    const ps = cfg.players === 2 ? cfg.picks.slice(0, 2) : [cfg.picks[0]], others = RACERS.map(r => r.id).filter(i => !ps.includes(i));
    for (let i = others.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[others[i], others[j]] = [others[j], others[i]]; }
    let grid = cfg.mode === 'trial' ? ps : [...others.slice(0, 5), ...ps, ...others.slice(5)]; if (gp && gp.grid) grid = gp.grid;
    swap(new Race({ track: cfg.track, players: ps, speed: cfg.mode === 'trial' ? 'brisk' : cfg.speed, mode: cfg.mode === 'trial' ? 'trial' : 'race', grid, quality: { shadows: !TOUCH && ps.length === 1 }, ghost: store.get('best', {})[cfg.track], onEvent: event }));
    if (cfg.mode === 'trial') { const k = race.players[0]; k.item = 'fizz3'; k.uses = 3; }
    buildHud(); show(''); layout(); clearKeys(); Sound.engine(ps.length); Sound.music(null); $('load').hidden = true; last = performance.now();
  }, 40);
}
function event(type, k, v) {
  const p = k ? k.player : -1;
  if (type === 'count') { Sound.play('count', v); hudEls.forEach((h, i) => msg(i, v ? String(v) : 'GO!', 1)); if (!v) Sound.music(race.def.music); return; }
  if (type === 'use' && p < 0) { const near = race.players.some(q => Math.hypot(q.x - k.x, q.z - k.z) < 40); if (near) Sound.play('use', v); return; }
  if (p < 0) { if (type === 'hit' && v && v.player >= 0) { msg(v.player, 'Got ' + (k.human || k.r.name) + '!'); Sound.play('berry'); } return; }
  Sound.play(type, v);
  if (type === 'hit' || (type === 'wall' && v > .4)) race.cams[p].shake = 1;
  if (type === 'lap') { const n = k.lap; msg(p, n === LAPS ? 'Final lap!' : race.mode === 'trial' ? clock(v) : 'Lap ' + n); if (n === LAPS && race.players.length === 1) Sound.music(race.def.music, true); }
  if (type === 'best') { const b = store.get('best', {}); b[cfg.track] = v; store.set('best', b); if (!k.done) msg(p, 'Best lap ' + clock(v.time)); }
  if (type === 'finish') { msg(p, race.mode === 'trial' ? 'Finished!' : ord(k.rank) + ' place!', 0, 1); if (race.players.every(q => q.done)) { endT = 3.2; Sound.music(null); } }
}
const line = (i, id, player, a, b, who) => `<div class="res ${player >= 0 ? 'p' + player : ''}"><i>${i}</i><img alt="" src="${face[id]}"><span>${who || racer(id).name}</span><span>${a}</span><span>${b}</span></div>`;
function button(txt, go, fn) { const b = document.createElement('button'); b.textContent = txt; if (go) b.className = 'go'; b.onclick = fn; $('resBtns').append(b); }
function results() {
  Sound.hush(); endT = -1; if (race.net) { $('resBtns').dataset.net = ''; Online.results(); show('results'); return; } $('resBtns').innerHTML = ''; const R = race.results(), quit = () => { gp = null; demo(); show('title'); };
  if (race.mode === 'trial') {
    const k = race.players[0], best = store.get('best', {})[cfg.track]; $('resTitle').textContent = race.newBest ? 'New best lap!' : 'Time trial finished';
    $('resBody').innerHTML = k.laps.map((t, i) => line(i + 1, k.r.id, best && Math.abs(t - best.time) < .001 ? 0 : -1, 'Lap ' + (i + 1), clock(t))).join('') + line('', k.r.id, -1, 'Total', clock(k.time));
    button('Menu', 0, quit); button('Other track', 0, () => { demo(); drawTracks(); show('tracks'); }); button('Try again', 1, launch);
  } else if (gp) {
    R.forEach((r, i) => gp.pts[r.id] += POINTS[i]); $('resTitle').textContent = `Race ${gp.i + 1} of 4: ${race.def.name}`;
    $('resBody').innerHTML = R.map((r, i) => line(i + 1, r.id, r.player, clock(r.time), '+' + POINTS[i])).join(''); button('Quit', 0, quit); button('Standings', 1, () => standings(R, quit));
  } else {
    $('resTitle').textContent = race.def.name; $('resBody').innerHTML = R.map((r, i) => line(i + 1, r.id, r.player, clock(r.time), r.done ? '' : 'est.')).join('');
    button('Menu', 0, quit); button('Other track', 0, () => { demo(); drawTracks(); show('tracks'); }); button('Race again', 1, launch);
  }
  show('results');
}
function standings(R, quit) {
  const who = Object.fromEntries(R.map(r => [r.id, r.player])), pos = Object.fromEntries(R.map((r, i) => [r.id, i])), S = Object.keys(gp.pts).sort((a, b) => gp.pts[b] - gp.pts[a] || pos[a] - pos[b]);
  const end = gp.i === 3; $('resBtns').innerHTML = ''; $('resTitle').textContent = end ? (who[S[0]] >= 0 ? 'You won the Grand Prix!' : `${racer(S[0]).name} wins the Grand Prix`) : 'Standings';
  $('resBody').innerHTML = (end ? `<div class="podium">${[1, 0, 2].map(i => `<span><img alt="" src="${face[S[i]]}"><div style="padding-block:${[22, 12, 4][i]}px">${i + 1}<b>${racer(S[i]).name}</b></div></span>`).join('')}</div>` : '') + S.map((id, i) => end && i < 3 && who[id] < 0 ? '' : line(i + 1, id, who[id], '', gp.pts[id] + ' pts')).join('');
  if (end) { Sound.play('finish'); button('Menu', 1, quit); gp = null; } else { button('Quit', 0, quit); button('Next: ' + TRACKS[gp.i + 1].name, 1, () => { gp.i++; gp.grid = S.slice().reverse(); cfg.track = TRACKS[gp.i].id; launch(); }); }
  $('results').scrollTop = 0; if (!TOUCH) $('resBtns').lastChild.focus();
}
function pause(on) { if (!race || race.mode === 'demo' || endT >= 0 || (on && screen !== '')) return; clearKeys(); $('restart').hidden = !!race.net; $('pause').querySelector('h2').textContent = race.net ? 'Race menu' : 'Paused'; $('quit').textContent = race.net ? 'Leave race' : 'Quit to menu'; $('raceGoesOn').hidden = !race.net;
  if (race.net) { show(on ? 'pause' : ''); if (!on && document.activeElement) document.activeElement.blur(); return; } // others are racing, so nothing stops
  paused = on; if (on) { Sound.hush(); Sound.music(null); show('pause'); } else { show(''); if (race.state === 'go') Sound.music(race.def.music); document.activeElement && document.activeElement.blur(); } }
$('pauseBtn').onclick = () => pause(true); $('resume').onclick = () => pause(false); $('restart').onclick = launch; $('quit').onclick = () => { if (race.net) { Online.leave(); return; } gp = null; demo(); show('title'); };
document.addEventListener('visibilitychange', () => { if (document.hidden && !(race && race.net)) pause(true); }); addEventListener('blur', () => clearKeys());

/* ---------- heads-up display ---------- */
let map = null;
function buildHud() {
  const base = document.createElement('canvas'); base.width = base.height = 220; const m = drawMap(base, race.def, '#ffffff', '#2b0f1fb0'); map = { base, m };
  $('huds').innerHTML = race.players.map(() => `<div class="hud"><div class="lines"></div><div class="lap"></div><div class="pals"></div><div class="slot"></div><div class="ber"></div><div class="pos"></div><canvas width="220" height="220"></canvas><div class="msg"></div></div>`).join('');
  hudEls = qa('.hud').map(e => { const o = { e, c: {}, hold: 0 }; for (const n of ['lines', 'pals', 'lap', 'slot', 'ber', 'pos', 'msg']) o[n] = e.querySelector('.' + n); o.map = e.querySelector('canvas').getContext('2d'); if (race.mode === 'trial') o.ber.hidden = o.pos.hidden = true; return o; }); document.body.classList.toggle('touching', TOUCH);
}
function msg(i, t, big, stay) { const h = hudEls[i]; if (!h || h.hold) return; h.msg.className = 'msg'; void h.msg.offsetWidth; h.msg.textContent = t; h.msg.className = 'msg on' + (big ? ' big' : '') + (stay ? ' stay' : ''); if (stay) h.hold = 1; }
function put(h, key, val, fn) { if (h.c[key] !== val) { h.c[key] = val; fn(val); } }
const ids = Object.keys(ITEMS); let tick = 0;
function hud() {
  tick++; race.players.forEach((k, i) => {
    const h = hudEls[i]; if (!h) return;
    put(h, 'pos', k.rank, v => h.pos.innerHTML = `${v}<small>${ord(v).slice(1)}</small>`); put(h, 'ber', k.berries, v => h.ber.textContent = v);
    if (race.net) { const pals = race.humans.filter(o => o !== k).sort((a, b) => a.rank - b.rank); put(h, 'pals', pals.map(o => o.rank + o.human).join('|'), () => h.pals.replaceChildren(...pals.map(o => { const e = document.createElement('div'), b = document.createElement('b'); b.textContent = ord(o.rank); e.append(b, o.human); return e; }))); }
    const t = k.done ? k.time : race.t, lt = race.t - k.lapT; put(h, 'lap', (t * 20 | 0) + '/' + k.lap, () => h.lap.innerHTML = `Lap ${Math.max(1, Math.min(LAPS, k.lap))}/${LAPS}<span>${clock(race.mode === 'trial' && !k.done ? lt : t)}${race.ghost ? ' &nbsp; Best ' + clock(race.ghost.time) : ''}</span>`);
    const it = k.roll > 0 ? ids[(race.clock * 14 | 0) % ids.length] : k.item, key = it + '|' + k.uses + '|' + (k.roll > 0); put(h, 'slot', key, () => { h.slot.className = 'slot' + (k.roll > 0 ? ' roll' : ''); h.slot.innerHTML = it ? ICON[it === 'fizz3' && !k.roll && k.uses < 3 ? 'fizz' : it] + (it === 'fizz3' && !k.roll ? `<b>${k.uses}</b>` : '') : ''; if (TOUCH) $('tItem').firstElementChild.innerHTML = it ? ICON[it] : ''; });
    put(h, 'fast', k.boost > 0 || k.kiteT > 0, v => h.lines.style.opacity = v ? 1 : 0);
    if (k.wrong > 1 && !k.done) { if (!h.wrong) { h.wrong = 1; h.msg.className = 'msg stay'; h.msg.textContent = 'Turn around!'; } } else if (h.wrong) { h.wrong = 0; h.msg.className = 'msg'; }
    if (tick % 3 === i) { const g = h.map, { k: s, ox, oz } = map.m; g.clearRect(0, 0, 220, 220); g.drawImage(map.base, 0, 0); const dot = (o, r) => { g.fillStyle = hex(o.r.c1); g.strokeStyle = o.player >= 0 ? (o.player ? '#7bdff2' : '#ffc928') : o.human ? '#7bdff2' : '#2b0f1f'; g.lineWidth = o.player >= 0 || o.human ? 6 : 3; g.beginPath(); g.arc(o.x * s + ox, o.z * s + oz, r, 0, 7); g.stroke(); g.fill(); }; race.karts.forEach(o => o.player < 0 && dot(o, 7)); race.players.forEach(o => dot(o, 11)); }
  });
}
let views = [[0, 0, 1, 1]];
function layout() { const two = race && race.players.length === 2; views = !two ? [[0, 0, 1, 1]] : innerWidth / innerHeight > 1.5 ? [[0, 0, .5, 1], [.5, 0, .5, 1]] : [[0, 0, 1, .5], [0, .5, 1, .5]]; hudEls.forEach((h, i) => { const v = views[i], s = h.e.style; s.left = v[0] * 100 + '%'; s.top = v[1] * 100 + '%'; s.width = v[2] * 100 + '%'; s.height = v[3] * 100 + '%'; }); }

/* ---------- input: keyboard, gamepad, touch ---------- */
const keys = {}, taps = {}; function clearKeys() { for (const k in keys) keys[k] = 0; for (const k in taps) taps[k] = 0; T.steer = T.gas = T.drift = T.brake = T.item = 0; fingers.clear(); qa('.tb').forEach(b => b.classList.remove('down')); }
const fingers = new Map(), T = { steer: 0, gas: 0, drift: 0, brake: 0, item: 0 }, padHeld = [0, 0];
addEventListener('keydown', e => {
  if (screen === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { pause(false); return; }
  if (screen !== '' && e.target.tagName === 'INPUT') { if (e.code === 'Escape' || (e.code === 'Enter' && !e.target.form)) e.target.blur(); return; }
  if (screen !== '') { if (e.code === 'Escape') { const b = $(screen).querySelector('.back'); b && b.click(); } else if (/^Arrow/.test(e.code)) menuMove(e); return; }
  if (e.ctrlKey || e.metaKey) return; if (e.code === 'Escape' || e.code === 'KeyP') { pause(true); return; }
  if (!e.repeat) taps[e.code] = 1; keys[e.code] = 1; if (/^(Arrow|Space|Enter|Slash|Period|Numpad|Tab|Quote)/.test(e.code)) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = 0; });
function menuMove(e) { // arrow keys hop to the nearest button in that direction
  const all = qa('button', $(screen)).filter(b => b.offsetParent), cur = document.activeElement.getBoundingClientRect(), cx = cur.x + cur.width / 2, cy = cur.y + cur.height / 2, [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code]; let b = null, bd = 1e9;
  for (const o of all) { if (o === document.activeElement) continue; const r = o.getBoundingClientRect(), x = r.x + r.width / 2 - cx, y = r.y + r.height / 2 - cy, f = x * dx + y * dy, s = Math.abs(x * dy + y * dx); if (f > 4 && f + s * 2 < bd) { bd = f + s * 2; b = o; } } if (b) { b.focus(); e.preventDefault(); }
}
const SETS = { solo: { l: ['ArrowLeft', 'KeyA'], r: ['ArrowRight', 'KeyD'], g: ['ArrowUp', 'KeyW'], b: ['ArrowDown', 'KeyS'], d: ['Space'], i: ['KeyE', 'Enter', 'KeyX'] }, p1: { l: ['KeyA'], r: ['KeyD'], g: ['KeyW'], b: ['KeyS'], d: ['Space'], i: ['KeyE', 'KeyQ'] }, p2: { l: ['ArrowLeft'], r: ['ArrowRight'], g: ['ArrowUp'], b: ['ArrowDown'], d: ['Period', 'Numpad0'], i: ['Slash', 'Enter', 'NumpadEnter', 'NumpadDecimal'] } };
function input() {
  let pads = []; try { pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean); } catch (e) {}
  race.players.forEach((k, i) => {
    const s = race.players.length === 1 ? SETS.solo : i ? SETS.p2 : SETS.p1, on = a => a.some(c => keys[c]), I = k.inp; let st = (on(s.r) ? 1 : 0) - (on(s.l) ? 1 : 0), g = on(s.g), b = on(s.b), d = on(s.d), it = s.i.some(c => taps[c]);
    const p = pads[i], B = n => p && p.buttons[n] && p.buttons[n].pressed;
    if (p) { const a = p.axes[0] || 0; if (Math.abs(a) > .15) st = a; if (B(14)) st = -1; if (B(15)) st = 1; g = g || B(0); b = b || B(1); d = d || B(5) || B(7); const h = B(2) || B(4); if (h && !padHeld[i]) it = true; padHeld[i] = h; if (B(9)) pause(true); }
    if (TOUCH && !i) { st = st || T.steer; d = d || T.drift; b = b || T.brake; g = g || T.gas || (T.drift && !b); it = it || T.item; T.item = 0; }
    if (k.done) return; I.steer = st; I.gas = g ? 1 : 0; I.brake = b ? 1 : 0; I.drift = d ? 1 : 0; if (it) I.item = 1;
  }); for (const c in taps) taps[c] = 0;
}
{ // Touch: every finger is matched to the button it's on, so thumbs can slide from one button to another.
  const zone = $('touch'), PADS = [['tLeft', 'left'], ['tRight', 'right'], ['tGas', 'gas'], ['tDrift', 'drift'], ['tBrake', 'brake'], ['tItem', 'item']]; let held = {};
  const read = () => {
    const box = PADS.map(([id]) => $(id).getBoundingClientRect()), on = {}, mid = (box[0].right + box[1].left) / 2;
    for (const f of fingers.values()) {
      if (f.steer) { on[f.x < mid ? 'left' : 'right'] = 1; continue; } // anywhere near the arrows counts
      let best = -1, near = 1.3; box.forEach((r, i) => { const q = Math.hypot(f.x - r.x - r.width / 2, f.y - r.y - r.height / 2) / (r.width / 2); if (i > 1 && q < near) { near = q; best = i; } }); if (best > 0) on[PADS[best][1]] = 1;
    }
    PADS.forEach(([id, n]) => $(id).classList.toggle('down', !!on[n])); T.steer = (on.right ? 1 : 0) - (on.left ? 1 : 0); T.gas = on.gas || 0; T.drift = on.drift || 0; T.brake = on.brake || 0; if (on.item && !held.item) T.item = 1; held = on;
  };
  zone.onpointerdown = e => { const a = $('tLeft').getBoundingClientRect(), b = $('tRight').getBoundingClientRect(); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, steer: e.clientX < b.right + 22 && e.clientY > a.top - 50 }); try { zone.setPointerCapture(e.pointerId); } catch (x) {} read(); e.preventDefault(); };
  zone.onpointermove = e => { const f = fingers.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; read(); } };
  zone.onpointerup = zone.onpointercancel = e => { fingers.delete(e.pointerId); read(); };
  zone.addEventListener('touchmove', e => e.preventDefault(), { passive: false }); zone.oncontextmenu = e => e.preventDefault(); }
addEventListener('pointerdown', () => Sound.start()); addEventListener('keydown', () => Sound.start()); addEventListener('resize', size);

/* ---------- loop ---------- */
let last = performance.now(), avg = 16, seen = 0;
function advance(dt) {
  if (!race || paused) return; if (race.hold) { for (const k of race.karts) race.pose(k, dt); hud(); return; } if (screen === 'results') { race.fx.step(dt); }
  input(); const n = Math.max(1, Math.ceil(dt * 60 - .1)); for (let i = 0; i < n; i++) race.update(dt / n); if (race.net) Online.tick(dt);
  if (screen === '') { race.players.forEach((k, i) => Sound.rev(i, k.spd, k.inp.gas, k.drift)); hud(); if (endT >= 0 && (endT -= dt) < 0) results(); }
}
function draw(dt) {
  if (!race) return; const W = innerWidth, H = innerHeight; renderer.setScissorTest(views.length > 1);
  views.forEach((v, i) => { const x = v[0] * W, w = v[2] * W, h = v[3] * H, y = H - v[1] * H - h; renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.render(race.scene, race.view(i, w / h, dt)); });
}
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last, dt = Math.min(race && race.net ? 1 : .1, raw / 1000); last = now; if (dt <= 0) return; advance(dt); draw(paused ? 0 : dt);
  if (raw < 200 && !paused) { avg += (raw - avg) * .03; if (++seen > 150 && avg > 24 && slow < 2) { slow++; seen = 0; avg = 16; size(); } } // lower resolution if the device struggles
}
function boot() { portraits(); size(); seg(); setMuteLabel(); demo(); show('title'); size(); $('load').hidden = true; requestAnimationFrame(frame);
  Online.setup({ $, show, demo, build, button, line, clock, ord, racer, face, cfg, store, TOUCH, msg: t => msg(0, t), screen: () => screen, get race() { return race; }, background() { const now = performance.now(), dt = (now - last) / 1000; if (dt > .03) { last = now; advance(Math.min(1, dt)); } } });
}
function setMuteLabel() { Sound.muted = store.get('mute', false); for (const i of ['muteBtn', 'pMute']) $(i).textContent = Sound.muted ? 'Sound off' : 'Sound on'; }
window.ZOOM = { get race() { return race; }, cfg, launch, advance, draw, results }; // handy for testing in the console
const ready = document.fonts && document.fonts.load ? Promise.race([document.fonts.load('900 74px Rubik'), new Promise(r => setTimeout(r, 1500))]) : Promise.resolve(); ready.then(boot, boot);
}
