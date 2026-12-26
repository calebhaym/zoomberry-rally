// Play with friends: the lobby, the join code, and keeping everyone's race in step.
// main.js calls Online.setup(G) with the bits of the menus and loop it needs.

const Online = (() => {
  const PROTO = 1, SEATS = 4, SEND_EVERY = .05, LOAD_WAIT = 15000;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const clean = s => String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 12);
  const secret = n => [...crypto.getRandomValues(new Uint8Array(n))].map(v => 'abcdefghjkmnpqrstuvwxyz23456789'[v % 31]).join('');
  const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map(v => 'BCDFGHJKLMNPQRSTVWXZ'[v % 20]).join(''); // no vowels, so no accidental words
  const isRacer = id => RACERS.some(r => r.id === id), isTrack = id => TRACKS.some(t => t.id === id), isSpeed = id => SPEEDS.some(s => s.id === id);
  let G, S = null; // S is the current room
  // S: {host, code, open, seat, crew:[{seat,name,racer,ready,link,token}], track, speed, race}
  // S.race: {n, order, seats:{seat: kart index}, ready:Set, at, over, final, queue, built}

  const me = () => S.crew.find(p => p.seat === S.seat);
  const link = () => location.href.split(/[?#]/)[0].replace(/index\.html$/, '') + '#' + S.code;
  const name = p => p.name || 'Player ' + (p.seat + 1);
  const racing = () => !!(S && S.race && !S.race.over);

  /* ---------- opening, joining and leaving ---------- */
  function room(host, code) { const c = G.cfg, saved = G.store.get('online', {}); S = { host, code, open: false, seat: host ? 0 : -1, crew: [], track: isTrack(c.track) ? c.track : 'bay', speed: isSpeed(c.speed) ? c.speed : 'brisk', race: null, word: '', want: { name: clean(saved.name), racer: isRacer(saved.racer) ? saved.racer : c.picks[0] } }; $('myName').value = S.want.name; }
  function host() {
    room(true, newCode()); S.crew = [{ seat: 0, name: S.want.name, racer: S.want.racer }]; S.word = 'opening'; draw(); G.show('lobby'); openHost(0);
  }
  function openHost(tries) {
    Net.host(S.code, { ready() { S.open = true; S.word = ''; draw(); }, link() {}, msg: hostHears, gone: guestGone,
      status(w) { if (w === 'busy' && tries < 3) { S.code = newCode(); openHost(tries + 1); } else { S.word = w; draw(); } } });
  }
  function join(code) {
    code = code_(code).toUpperCase(); if (!code) return; if (S) leave(true); room(false, code); history.replaceState(null, '', '#' + code); S.word = 'joining'; draw(); G.show('lobby');
    let token; try { token = sessionStorage.getItem('zoomberry.token'); if (!token) sessionStorage.setItem('zoomberry.token', token = secret(16)); } catch (e) { token = secret(16); }
    Net.join(code, { link(l) { S.link = l; l.send({ t: 'hi', v: PROTO, token, name: S.want.name, racer: S.want.racer }); }, msg: guestHears,
      gone(l, bye) { S.open = false; S.link = null; if (bye) { end('The host closed this race.'); return; } if (S.race) { S.race = null; G.demo(); } S.crew = []; $('load').hidden = true; G.show('lobby'); draw(); },
      status(w) { S.word = w; draw(); } });
  }
  function leave(quiet) { Net.close(); S = null; $('load').hidden = true; if (location.hash) history.replaceState(null, '', location.pathname + location.search); if (!quiet) { G.demo(); G.show('title'); } }
  function end(text) { leave(); $('noticeText').textContent = text; G.show('notice'); }

  /* ---------- what the host hears ---------- */
  function hostHears(l, m) {
    let p = S.crew.find(c => c.link === l);
    if (m.t === 'hi' && !p) {
      if (m.v !== PROTO) { l.send({ t: 'no', why: 'version' }); return; }
      const token = String(m.token).slice(0, 20); p = S.crew.find(c => c.token === token); // the same person coming back
      if (p) { const old = p.link; p.link = l; p.ready = false; if (old && old !== l) old.drop(); }
      else {
        const seat = [1, 2, 3].find(i => !S.crew.some(c => c.seat === i)); if (seat === undefined || S.crew.length >= SEATS) { l.send({ t: 'no', why: 'full' }); return; }
        p = { seat, token, link: l, name: clean(m.name), racer: '' }; S.crew.push(p); S.crew.sort((a, b) => a.seat - b.seat); p.racer = free(m.racer, p); Sound.play('berry');
      }
      share(); return;
    }
    if (!p) return;
    if (m.t === 'me') { p.name = clean(m.name); if (isRacer(m.racer)) { const r = free(m.racer, p); if (r === m.racer) p.racer = r; } share(); return; }
    if (m.t === 'up') { p.ready = !!m.on; if (p.ready) Sound.play('berry'); share(); return; }
    const R = S.race; if (!R || m.n !== R.n || R.seats[p.seat] === undefined) return; const i = R.seats[p.seat];
    if (m.t === 'ready') { R.ready.add(p.seat); begin(); }
    else if (m.t === 'k' && R.built && G.race.karts[i].human && Array.isArray(m.k) && m.k[0] === i) G.race.take(m.k);
    else if (m.t === 'ev' && R.built && G.race.karts[i].human && G.race.netEvent(m.e, i, m.d)) { Net.all({ t: 'ev', n: R.n, i, e: m.e, d: m.d }, l); if (m.e === 'finish') check(); }
  }
  function guestGone(l) {
    const p = S.crew.find(c => c.link === l); if (!p) return; S.crew = S.crew.filter(c => c !== p); const R = S.race, i = R && R.seats[p.seat];
    if (R && i !== undefined && !R.over) { delete R.seats[p.seat]; R.ready.delete(p.seat); if (R.built) { G.race.takeOver(G.race.karts[i]); G.msg(name(p) + ' left'); } else R.queue.push({ t: 'left', i }); Net.all({ t: 'left', n: R.n, i, who: name(p) }); begin(); check(); }
    share();
  }
  function free(want, p) { const used = S.crew.filter(c => c !== p).map(c => c.racer); return isRacer(want) && !used.includes(want) ? want : RACERS.find(r => !used.includes(r.id)).id; }
  function share() { // tell every guest what the lobby looks like
    const crew = S.crew.map(({ seat, name, racer, ready }) => ({ seat, name, racer, ready: !!ready })); for (const p of S.crew) if (p.link) p.link.send({ t: 'lobby', seat: p.seat, crew, track: S.track, speed: S.speed, busy: racing() }); draw();
  }

  /* ---------- what a guest hears ---------- */
  function guestHears(l, m) {
    if (m.t === 'no') { end(m.why === 'full' ? 'This race already has four players.' : 'You and the host have different versions of the game. Both of you should refresh the page, then try again.'); return; }
    if (m.t === 'lobby') {
      if (!Array.isArray(m.crew) || !Number.isInteger(m.seat)) return; S.crew = m.crew.slice(0, SEATS).filter(p => p && isRacer(p.racer) && Number.isInteger(p.seat)).map(p => ({ seat: p.seat, name: clean(p.name), racer: p.racer, ready: !!p.ready }));
      S.seat = m.seat; if (isTrack(m.track)) S.track = m.track; if (isSpeed(m.speed)) S.speed = m.speed; S.busy = !!m.busy; S.open = true; S.word = ''; draw(); return;
    }
    if (m.t === 'start') {
      if (!Array.isArray(m.grid) || m.grid.length !== RACERS.length || !m.grid.every(isRacer) || new Set(m.grid).size !== m.grid.length || !isTrack(m.track) || !isSpeed(m.speed) || !Array.isArray(m.who)) return;
      const who = m.who.slice(0, SEATS).filter(w => Array.isArray(w) && Number.isInteger(w[0]) && isRacer(w[1])).map(w => [w[0], w[1], clean(w[2])]); if (who.some(w => w[0] === S.seat)) build({ n: m.n, grid: m.grid, track: m.track, speed: m.speed, who }); return;
    }
    const R = S.race; if (!R || m.n !== R.n) return; if (!R.built) { if (R.queue.length < 400) R.queue.push(m); return; }
    if (m.t === 'k' && Array.isArray(m.k)) m.k.slice(0, 8).forEach(a => G.race.take(a));
    else if (m.t === 'ev') { G.race.netEvent(m.e, m.i, m.d); if (m.e === 'finish') refresh(); }
    else if (m.t === 'go') go(+m.at - l.offset);
    else if (m.t === 'left') { const k = G.race.karts[m.i]; if (k && k.human && k.player < 0) { G.race.takeOver(k); G.msg(clean(m.who) + ' left'); } refresh(); }
    else if (m.t === 'over') { R.over = true; if (Array.isArray(m.rows)) R.final = m.rows.slice(0, 8).filter(r => r && isRacer(r.id) && Number.isFinite(r.time)).map(r => ({ id: r.id, human: clean(r.human), time: r.time, done: !!r.done })); refresh(); }
  }

  /* ---------- a race ---------- */
  function start() { // host only
    const n = (S.count = (S.count || 0) + 1), mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };
    const people = mix(S.crew.map(p => p.racer)), rest = mix(RACERS.map(r => r.id).filter(i => !people.includes(i))), front = Math.min(3, rest.length), grid = [...rest.slice(0, front), ...people, ...rest.slice(front)];
    const who = S.crew.map(p => [p.seat, p.racer, name(p)]), m = { t: 'start', n, grid, track: S.track, speed: S.speed, who }; Net.all(m); build(m); for (const p of S.crew) p.ready = false; share(); // everyone readies up again for the next one
    setTimeout(() => { if (S && S.race && S.race.n === n && !S.race.at) begin(true); }, LOAD_WAIT);
  }
  function build(m) {
    const R = S.race = { n: m.n, seats: {}, ready: new Set(), at: 0, over: false, final: null, queue: [], built: false, sent: 0, who: m.who }, mine = m.who.find(w => w[0] === S.seat)[1]; S.busy = true;
    for (const [seat, id] of m.who) R.seats[seat] = m.grid.indexOf(id);
    G.build({ track: m.track, speed: m.speed, grid: m.grid, players: [mine], net: { host: S.host, names: Object.fromEntries(m.who.map(w => [w[1], w[2]])), send: (e, i, d) => tell(e, i, d) } }, () => {
      if (!S || S.race !== R) return false; R.built = true; $('load').textContent = 'Waiting for everyone'; $('load').hidden = false;
      const q = R.queue; R.queue = []; q.forEach(m => S.host ? G.race.takeOver(G.race.karts[m.i]) : guestHears(S.link, m));
      if (S.host) { R.ready.add(0); begin(); } else S.link.send({ t: 'ready', n: R.n }); return true;
    });
  }
  function begin(force) { const R = S.race; if (!R || R.at || !R.built || !(force || Object.keys(R.seats).every(s => R.ready.has(+s)))) return; const at = Net.now() + 400; Net.all({ t: 'go', n: R.n, at }); go(at); }
  function go(at) { S.race.at = Number.isFinite(at) ? at : Net.now(); G.race.hold = false; $('load').hidden = true; }
  function tell(e, i, d) { const R = S && S.race; if (!R || R.quiet) return; const m = { t: 'ev', n: R.n, i, e, d }; if (S.host) Net.all(m); else if (S.link) S.link.send(m); if (e === 'finish') check(); }
  function tick(dt) { // runs after every step of an online race
    const R = S && S.race, race = G.race; if (!R || !R.at || !race || !race.net) return;
    const e = (Net.now() - R.at) / 1000 - 4.2; if (race.state === 'count') { if (Math.abs(race.count + e) > .08) race.count = Math.max(.001, -e); } else if (e > 0) race.t = Math.abs(race.t - e) > .15 ? e : race.t + (e - race.t) * Math.min(1, dt * 4); // keep everyone's race clock together
    if (R.over && (R.after = (R.after || 0) + dt) > 5) { R.quiet = true; return; }
    if ((R.sent += dt) < SEND_EVERY || race.state !== 'go') return; R.sent = Math.min(R.sent - SEND_EVERY, SEND_EVERY);
    if (!S.host) { if (S.link) S.link.quick({ t: 'k', n: R.n, k: race.pack(race.players[0]) }); return; }
    const all = race.karts.map(k => k.net ? k.snap && k.snap.raw : race.pack(k)); for (const p of S.crew) if (p.link) p.link.quick({ t: 'k', n: R.n, k: all.filter(a => a && a[0] !== R.seats[p.seat]) });
  }
  function check() { // the host calls it once every person has finished or left
    const R = S && S.race; if (!S || !S.host || !R || !R.built || R.over || !G.race.humans.every(k => k.done)) { refresh(); return; }
    R.over = true; R.final = G.race.results().map(({ id, human, time, done }) => ({ id, human, time, done })); Net.all({ t: 'over', n: R.n, rows: R.final }); share(); refresh();
  }

  /* ---------- results ---------- */
  function refresh() { if (S && S.race && G.screen() === 'results') results(); else if (S && G.screen() === 'lobby') draw(); }
  function results() {
    const R = S.race, race = G.race, k = race.players[0], rows = R.final || race.results(), place = rows.findIndex(r => r.id === k.r.id) + 1;
    $('resTitle').textContent = R.over ? (place === 1 ? 'You won!' : `You came ${G.ord(place)}`) : 'You finished! Others are still racing';
    $('resBody').innerHTML = rows.map((r, i) => G.line(r.done || R.over ? i + 1 : '', r.id, r.id === k.r.id ? 0 : r.human ? 1 : -1, r.done || R.over ? G.clock(r.time) : 'Racing', R.over && !r.done ? 'est.' : '', r.human ? esc(r.human) + ` <small>${G.racer(r.id).name}</small>` : '')).join('');
    if (G.screen() !== 'results' || !$('resBtns').dataset.net) { $('resBtns').innerHTML = ''; $('resBtns').dataset.net = 1; G.button('Leave', 0, () => leave()); G.button('Back to lobby', 1, () => { G.show('lobby'); draw(); }); }
  }

  /* ---------- lobby screen ---------- */
  const WORDS = {
    opening: 'Opening your race', joining: 'Joining the race', finding: 'Looking for the host. Check the code is right, and ask them to have the game open on their screen.',
    blocked: 'Found the host, but one of your networks is blocking the connection. Still trying. Switching from Wi-Fi to cell data, or the other way, often fixes it.',
    lost: 'Lost the connection to the host. Trying to get back in.', offline: 'Can\'t reach the connection service. Check your internet.', busy: 'Couldn\'t open a race. Go back and try again.',
    unsupported: 'This browser can\'t play online races. Try Safari, Chrome or Edge.', gaveup: 'Couldn\'t reach the host. Ask them for a new code.'
  };
  function draw() {
    if (!S) return; const mine = me(), friends = S.crew.length - 1, R = S.race;
    $('codeText').textContent = S.code; $('inviteBtn').textContent = G.TOUCH && navigator.share ? 'Send invite' : 'Copy invite'; $('inviteBtn').disabled = !S.open;
    $('crew').innerHTML = [0, 1, 2, 3].map(i => { const p = S.crew.find(c => c.seat === i); return p ? `<li class="${i === S.seat ? 'you' : ''}"><img alt="" src="${G.face[p.racer]}"><span><b>${esc(name(p))}</b>${i ? '' : i === S.seat ? 'You, Host' : 'Host'}${i ? `<i class="${p.ready ? 'up' : ''}">${p.ready ? '&#10003; Ready' : 'Not ready'}</i>` : ''}</span></li>` : '<li class="empty"><span>Open spot</span></li>'; }).join('');
    const used = S.crew.filter(p => p.seat !== S.seat).map(p => p.racer), pick = mine ? mine.racer : S.want.racer;
    for (const b of $('mini').children) { const id = b.dataset.r; b.className = id === pick ? 'on' : ''; b.disabled = used.includes(id); b.setAttribute('aria-pressed', id === pick); }
    for (const b of $('lobTracks').children) { b.className = b.dataset.t === S.track ? 'on' : ''; b.disabled = !S.host; } for (const b of $('lobSpeed').children) { b.className = b.dataset.v === S.speed ? 'on' : ''; b.disabled = !S.host; }
    $('lobHint').textContent = S.host ? 'You choose' : 'The host chooses';
    const waiting = R && R.built && !R.over ? G.race.humans.filter(k => !k.done).map(k => k.player >= 0 ? 'you' : k.human) : [];
    const slow = S.crew.filter(p => p.seat && !p.ready).map(name), up = !!(mine && mine.ready);
    $('netMsg').textContent = WORDS[S.word] || (S.host ? !friends ? 'Give a friend the join code. They\'ll show up here when they enter it.' : waiting.length ? `Still racing: ${waiting.join(', ')}. Starting now ends that race.` : slow.length ? `Waiting for ${slow.join(', ')} to get ready.` : 'Everyone\'s ready!' : (S.busy ? 'A race is on. You\'ll be in the next one. ' : '') + (up ? S.busy ? '' : 'You\'re ready. Waiting for the host to start.' : 'Press Ready when you\'re set.'));
    const b = $('lobGo'); b.disabled = !S.open || (S.host ? !friends : !mine); b.textContent = S.host ? friends && slow.length ? 'Start anyway' : R ? 'Next race' : 'Start race' : up ? 'Not ready' : 'Ready'; b.className = (S.host ? slow.length : up) ? '' : 'go';
  }
  function change(patch) { // your own name or racer
    Object.assign(S.want, patch); G.store.set('online', S.want); const p = me(); if (S.host) { p.name = S.want.name; p.racer = free(S.want.racer, p); share(); } else if (S.link) S.link.send({ t: 'me', name: S.want.name, racer: S.want.racer }); draw();
  }
  async function invite() {
    const url = link(), text = `Race me in Zoomberry Rally! Join code: ${S.code}`, b = $('inviteBtn'); if (G.TOUCH && navigator.share) { try { await navigator.share({ title: 'Zoomberry Rally', text, url }); } catch (e) {} return; }
    let ok = true; try { await navigator.clipboard.writeText(text + '\n' + url); } catch (e) { ok = false; }
    b.textContent = ok ? 'Copied' : 'Tell them the code'; setTimeout(() => { if (S) draw(); }, 1800);
  }

  function setup(g) {
    G = g; $('mini').innerHTML = RACERS.map(r => `<button data-r="${r.id}" aria-label="${r.name}" title="${r.name}"><img alt="" src="${G.face[r.id]}"></button>`).join('');
    $('lobTracks').innerHTML = TRACKS.map(t => `<button data-t="${t.id}">${t.name}</button>`).join(''); $('lobSpeed').innerHTML = SPEEDS.map(s => `<button data-v="${s.id}">${s.name}</button>`).join('');
    $('mFriends').onclick = () => { Sound.start(); Sound.play('click'); $('joinCode').value = ''; $('joinMsg').textContent = ''; G.show('friends'); }; $('hostBtn').onclick = () => { Sound.play('click'); host(); };
    $('joinCode').oninput = e => { const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5); if (v !== e.target.value) e.target.value = v; $('joinMsg').textContent = ''; };
    $('joinForm').onsubmit = e => { e.preventDefault(); const v = $('joinCode').value; if (v.length < 5) { $('joinMsg').textContent = 'A join code has five letters.'; return; } $('joinCode').blur(); Sound.play('click'); join(v); }; $('lobbyBack').onclick = () => leave(); $('noticeOk').onclick = () => G.show('title'); $('inviteBtn').onclick = invite;
    $('mini').onclick = e => { const b = e.target.closest('button'); if (b) { Sound.play('click'); change({ racer: b.dataset.r }); } }; $('myName').oninput = e => change({ name: clean(e.target.value) });
    $('lobTracks').onclick = e => { const b = e.target.closest('button'); if (b && S.host) { S.track = b.dataset.t; share(); } }; $('lobSpeed').onclick = e => { const b = e.target.closest('button'); if (b && S.host) { S.speed = b.dataset.v; share(); } };
    $('lobGo').onclick = () => { // the host starts; everyone else says whether they're ready
      if (!S || !S.open) return; if (S.host) { if (S.crew.length > 1) start(); return; }
      const p = me(); if (p && S.link) { p.ready = !p.ready; Sound.play('click'); S.link.send({ t: 'up', on: p.ready }); draw(); } };
    // A hidden tab stops drawing, but the race has to go on for everyone else, so a background timer keeps it moving.
    try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)']))); w.onmessage = () => { if (document.hidden && racing()) G.background(); }; } catch (e) {}
    let left = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else Net.wake(Date.now() - left); });
    addEventListener('hashchange', fromLink); fromLink();
  }
  function fromLink() { const m = /^#(?:race=)?([A-Za-z0-9]{5,12})$/.exec(location.hash); if (m && !(S && S.code === m[1].toUpperCase())) join(m[1]); }

  return { setup, tick, results, leave, get room() { return S; } };
})();
