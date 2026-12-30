// Online play: rooms, the table screen, and keeping every phone in step.
// The phone that opens the room is the host. It deals, checks every move and sends each player only their own hand.
(root => {
  const D = root.Dhumal, N = root.DhumalNet, B = root.DhumalBoom, KEY = 'dhumal-online-1';
  let H, box, sess = null, R = null, net = null, view = null;      // H: helpers from the scorekeeper. R: the room, on the host only.
  let up = false, since = 0, heard = 0, note = '', sel = new Set(), taking = false, fresh = null, joining = '', shown = false;
  const peers = new Map(), kicked = new Set();
  let ticker, botTimer, keepAwake;
  const esc = s => H.esc(s);
  const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const newCode = () => Array.from({ length: 5 }, () => ALPHA[D.rnd(ALPHA.length)]).join('');
  const save = () => { try { sess ? localStorage.setItem(KEY, JSON.stringify({ sess, R })) : localStorage.removeItem(KEY); } catch { } };
  const myName = () => { try { return localStorage.getItem('dhumal-name') || ''; } catch { return ''; } };
  const face = () => H.FACE[(R?.g || view?.g).rules.face];
  const seat = id => R.seats.find(s => s.id === id);
  const nameOf = id => view.seats.find(s => s.id === id)?.name || 'Someone';
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

  /* ---------- host ---------- */
  const freeName = n => { n = String(n || 'Player').trim().slice(0, 20) || 'Player'; let m = n, i = 2; while (R.seats.some(s => s.name.toLowerCase() === m.toLowerCase())) m = n + ' ' + i++; return m; };
  const addSeat = (name, tok, bot) => { let k = 0; while (R.seats.some(s => s.id === 'p' + k)) k++; const s = { id: 'p' + k, name: freeName(name), tok, bot: !!bot, level: bot === 'hard' ? 'hard' : 'normal', auto: false, on: true }; R.seats.push(s); return s; };
  const viewFor = id => {
    const t = R.t, open = R.phase === 'reveal' || R.phase === 'over';
    return {
      v: R.v, m: R.m, code: R.code, you: id, phase: R.phase, g: R.g, starter: R.starter,
      seats: R.seats.map(s => ({ id: s.id, name: s.name, bot: s.bot, level: s.level, auto: s.auto, on: s.on, host: s.id === 'p0' })),
      t: t && { order: t.order, start: t.start, turn: t.turn, last: t.last, deck: t.deck.length, move: t.move, counts: Object.fromEntries(t.order.map(p => [p, t.hands[p].length])), hand: t.hands[id] || [], hands: open ? t.hands : null }
    };
  };
  const sync = moved => {
    R.v++; if (moved) R.m++;
    save();
    for (const [tok, p] of peers) { const s = R.seats.find(x => x.tok === tok); if (s) net?.send(p.p, { t: 'view', view: viewFor(s.id) }); }
    take(viewFor('p0'));
    clearTimeout(botTimer);
    const s = R.phase === 'play' && seat(R.t.turn);
    if (s && (s.bot || s.auto)) { const m = R.m; botTimer = setTimeout(() => R && R.m === m && act(s.id, (s.bot && s.level === 'hard' ? D.thinkHard : D.think)(R.t, s.id, R.g.rules, face())), root.DHUMAL_FAST || 1500); }
  };
  const newRound = () => {
    const alive = H.tally(R.g).alive.map(p => p.id);
    let start = R.starter;
    if (!alive.includes(start)) start = alive[D.rnd(alive.length)];
    R.t = D.deal(alive, start); R.phase = 'play';
  };
  const begin = () => {
    const now = Date.now();
    R.g = { id: 'g' + now.toString(36) + N.hex(2), created: now, updated: now, ended: false, rules: H.cleanRules(H.setupRules()), players: R.seats.map(s => ({ id: s.id, name: s.name, join: 0, start: 0 })), rounds: [], adj: [] };
    R.starter = null; newRound(); sync(true);
  };
  // Every move, from any phone or the computer, is checked here.
  const act = (id, a) => {
    const t = R.t, alive = t?.order.includes(id);
    if (a.k === 'play' && R.phase === 'play' && alive) D.play(t, id, a.cards, a.take);
    else if (a.k === 'call' && R.phase === 'play' && t.turn === id) {
      const f = face(), rules = R.g.rules;
      if (D.sum(t.hands[id], f) > rules.callMax) throw Error(`You need ${rules.callMax} points or fewer to call.`);
      const hands = Object.fromEntries(t.order.map(p => [p, D.sum(t.hands[p], f)]));
      R.g.rounds.push({ caller: id, hands, over: {} }); R.g.updated = Date.now();
      const s = H.tally(R.g), row = s.rows.at(-1);
      R.starter = D.winner(t, id, row.ok, f); R.phase = s.win ? 'over' : 'reveal';
    } else if (a.k === 'next' && R.phase === 'reveal' && seat(id)) newRound();
    else return;
    sync(true);
  };
  const onGuest = (p, x) => {
    if (!R || typeof x.tok !== 'string') return;
    let s = R.seats.find(s => s.tok === x.tok);
    if (x.t === 'bye') { if (s) { peers.delete(x.tok); if (R.phase === 'lobby') R.seats = R.seats.filter(q => q !== s); else { s.auto = true; s.on = false; } sync(true); } return; }
    if (!s) {
      const why = kicked.has(x.tok) ? 'The host removed you from this room.' : R.phase !== 'lobby' ? 'That game has already started. Ask the host to start a new one.' : R.seats.length >= 8 ? 'That room is full.' : '';
      if (why) return void net.send(p, { t: 'no', why });
      s = addSeat(x.name, x.tok);
    }
    const was = peers.get(x.tok), back = !s.on || s.auto || !was || was.p !== p;
    peers.set(x.tok, { p, seen: Date.now() }); s.on = true; s.auto = false;
    if (back) sync();
    if (x.t === 'act') {
      if (x.m === R.m) try { return act(s.id, x.a); } catch (e) { return void net.send(p, { t: 'err', why: e.message }); }
      net.send(p, { t: 'view', view: viewFor(s.id) });
    } else if (!back && x.v !== R.v) net.send(p, { t: 'view', view: viewFor(s.id) });
  };
  const watch = () => {
    let ch = false;
    for (const s of R.seats) if (s.tok) { const on = Date.now() - (peers.get(s.tok)?.seen || 0) < 13000; if (s.on !== on) { s.on = on; ch = true; } }
    if (ch) sync(); else if (!up) draw();
  };
  const startHost = async () => {
    peers.clear(); clearInterval(ticker); ticker = setInterval(watch, 3000);
    const mine = R; since = Date.now(); let n = null;
    try { n = await N.host(R.code, { msg: onGuest, state: u => { if (up && !u) since = Date.now(); up = u; draw(); } }); } catch { }
    if (R !== mine) return n?.end();
    net = n; sync();
  };

  /* ---------- player ---------- */
  const hi = () => net?.send({ t: 'hi', tok: sess.tok, name: sess.name, v: view?.v ?? -1, n: N.hex(4) });
  const startGuest = async () => {
    const mine = sess; since = Date.now(); clearInterval(ticker);
    let n = null;
    try {
      n = await N.guest(sess.code, {
        found: () => setTimeout(hi), alive: () => { const lost = !hostHere(); heard = Date.now(); if (lost) draw(); }, state: u => { if (up && !u) since = Date.now(); up = u; draw(); },
        msg: x => {
          heard = Date.now();
          if (x.t === 'view') take(x.view);
          else if (x.t === 'err') { note = String(x.why); draw(); }
          else if (x.t === 'no' || x.t === 'closed') { end(); note = x.t === 'closed' ? 'The host closed the room.' : String(x.why); draw(); }
        }
      });
    } catch { }
    if (sess !== mine) return n?.end();
    net = n; ticker = setInterval(() => { hi(); if (!up || !hostHere()) draw(); }, 4000);
  };
  const hostHere = () => !!R || Date.now() - heard < 12000;
  const doIt = a => {
    note = '';
    if (!R) { net?.send({ t: 'act', tok: sess.tok, m: view.m, a, n: N.hex(4) }); return; }
    try { act('p0', a); } catch (e) { note = e.message; draw(); }
  };

  /* ---------- both ---------- */
  const take = v => {
    v.g = v.g && H.cleanGame(String(v.g.id), v.g);
    const old = view; view = v;
    if (old && old.m > v.m && !R) sel.clear();
    if (!old || old.m !== v.m) {
      taking = false; note = '';
      const mine = v.t?.hand || [], had = old?.t?.hand || [];
      const got = mine.filter(c => !had.includes(c));
      fresh = v.t?.move?.by === v.you && got.length === 1 ? got[0] : old?.t?.move?.by === v.you && mine.includes(fresh) ? fresh : null;
      sel = new Set([...sel].filter(c => mine.includes(c)));
    }
    if (v.phase === 'over' && v.g) H.keepGame(v.g);
    draw();
    if (v.phase === 'play') B.clear(); else if (old?.phase === 'play' && v.t && v.g && shown) moment();
  };
  const moment = () => {
    const t = view.t, r = view.g.rounds.at(-1), s = H.tally(view.g).rows.at(-1), me = view.you;
    if (s.ok) return B.won(nameOf(r.caller), r.caller === me);
    const by = [...s.beat].sort((a, b) => r.hands[a.id] - r.hands[b.id]), who = s.beat.some(p => p.id === me) ? me : by[0].id;
    const one = id => ({ name: id === me ? 'You' : nameOf(id), sum: r.hands[id], cards: order(t.hands?.[id] || []).map(c => card(c)) });
    B.caught({ caller: one(r.caller), by: one(who), names: list(by.map(p => p.name)), points: s.pts[r.caller], again: H.streak(view.g, r.caller) > 1, you: r.caller === me ? 'caller' : who === me ? 'catcher' : '' });
  };
  const end = () => { B.clear(); clearInterval(ticker); clearTimeout(botTimer); net?.end(); net = null; sess = R = view = null; up = false; heard = 0; sel.clear(); taking = false; fresh = null; peers.clear(); kicked.clear(); save(); try { keepAwake?.release(); } catch { } keepAwake = null; };
  const awake = async () => { try { if (sess && shown && !keepAwake && navigator.wakeLock) { keepAwake = await navigator.wakeLock.request('screen'); keepAwake.addEventListener('release', () => { keepAwake = null; }); } } catch { } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { net?.wake(); awake(); if (sess && !R) setTimeout(hi, 1200); } });

  /* ---------- screens ---------- */
  const SUIT = { S: ['♠', 'spades'], H: ['♥', 'hearts'], D: ['♦', 'diamonds'], C: ['♣', 'clubs'] }, RK = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }, LONG = { 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King' };
  const ok = c => /^(X[12]|[SHDC]([1-9]|1[0-3]))$/.test(c);
  const say = c => D.suit(c) === 'X' ? 'Joker' : `${LONG[D.rank(c)] || D.rank(c)} of ${SUIT[c[0]][1]}`;
  const card = (c, tag = 'span', more = '', cls = '') => !ok(c) ? '' : `<${tag} class="card ${'HD'.includes(c[0]) ? 'rd' : c[0] === 'X' ? 'jk' : ''} ${cls}" ${tag === 'button' ? `aria-label="${say(c)}"` : `role="img" aria-label="${say(c)}"`} ${more}>${c[0] === 'X' ? '<b>Joker</b><i></i>' : `<b>${RK[D.rank(c)] || D.rank(c)}</b><i>${SUIT[c[0]][0]}\uFE0E</i>`}</${tag}>`;
  const order = h => [...h].sort((a, b) => D.rank(a) - D.rank(b) || a.localeCompare(b));
  const status = () => {
    if (!sess) return '';
    const others = R ? R.seats.some(s => s.tok) || R.phase === 'lobby' : true;
    if (!up && others) return Date.now() - since < 12000 ? 'Connecting.' : 'Still can\'t connect. This network may be blocking the game. Try switching between Wi-Fi and mobile data. It keeps trying by itself.';
    if (R && R.phase === 'lobby') return 'Online. Others can join now.';
    if (!R && !hostHere()) return view ? 'Waiting for the host. Their phone may be locked.' : `Connected. Looking for room ${sess.code}. The host needs to have the app open on screen.`;
    return '';
  };
  const entry = () => `<section class="panel"><h2>Play online</h2><p>Everyone opens this app on their own phone. One person creates a room and shares its code.</p>
<label class="fld">Your name<input id="o-name" maxlength="20" autocomplete="nickname" value="${esc(myName())}"></label>
<button class="gold big full" data-o="create">Create a room</button></section>
<section class="panel"><h2>Join a room</h2><label class="fld">Room code<input id="o-code" maxlength="5" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(joining)}"></label><button class="line big full" data-o="join">Join</button></section><p class="onote" role="alert">${esc(note)}</p>`;
  const seats = () => view.seats.map(s => `<li><span class="dot ${s.on || s.bot ? 'on' : ''}"></span><b>${esc(s.name)}</b><small>${s.id === view.you ? 'You' : s.bot ? R ? '' : s.level === 'hard' ? 'Computer, hard' : 'Computer, normal' : s.host ? 'Host' : s.on ? 'Here' : 'Away'}</small>${R && s.bot ? `<button class="lv" data-o="level" data-v="${s.id}" aria-label="${esc(s.name)} plays ${s.level === 'hard' ? 'hard' : 'normal'}. Change level">${s.level === 'hard' ? 'Hard' : 'Normal'}</button>` : ''}${R && s.id !== 'p0' ? `<button data-o="kick" data-v="${s.id}" aria-label="Remove ${esc(s.name)}">×</button>` : ''}</li>`).join('');
  const lobby = () => `<section class="panel"><p class="mid">Room code</p><p class="code num">${esc(view.code)}</p><button class="line full" data-o="share">Share the invite link</button></section>
<section class="panel"><h2>Players</h2><ul class="seats" id="o-seats"></ul><div id="o-more"></div></section>
${R ? `<details class="panel" id="o-rules"><summary>Rules</summary><div id="rf">${H.rulesForm(H.setupRules())}</div></details>` : ''}<p class="onote" role="status" id="o-note"></p><div id="o-go"></div><button class="line" data-o="leave">${R ? 'Close the room' : 'Leave the room'}</button>`;
  const patchLobby = () => {
    document.getElementById('o-seats').innerHTML = seats();
    document.getElementById('o-more').innerHTML = R && view.seats.length < 8 ? '<p>Add a computer player</p><div class="row"><button class="line grow" data-o="bot" data-v="normal">Normal</button><button class="line grow" data-o="bot" data-v="hard">Hard</button></div>' : '';
    document.getElementById('o-note').textContent = note || status();
    document.getElementById('o-go').innerHTML = R ? `<button class="gold big full" data-o="begin"${view.seats.length < 2 ? ' disabled' : ''}>${view.seats.length < 2 ? 'Waiting for players' : 'Deal the cards'}</button>` : '<p>The host will start the game.</p>';
  };
  const moveText = () => {
    const t0 = view.t, m = t0.move, who = m && (m.by === view.you ? 'You' : nameOf(m.by));
const the = c => D.suit(c) === 'X' ? 'a joker' : 'the ' + say(c).toLowerCase();
    return !m ? `${nameOf(t0.start)} goes first and draws from the deck.` : `${who} put down ${m.cards.length > 1 ? m.cards.length + ' cards' : the(m.cards[0])} and took ${m.took === 'deck' ? 'from the deck' : the(m.took)}.`;
  };
  const table = () => {
    const t = view.t, g = view.g, tot = H.tally(g).tot, mine = t.turn === view.you, inn = t.order.includes(view.you), f = face(), pts = D.sum(t.hand, f), cards = [...sel], can = D.kind(cards);
    const others = [...t.order.slice(t.order.indexOf(view.you) + 1), ...(inn ? t.order.slice(0, t.order.indexOf(view.you)) : [])];
    const out = view.seats.filter(s => !t.order.includes(s.id) && s.id !== view.you);
    const turnName = nameOf(t.turn), ts = view.seats.find(s => s.id === t.turn);
    return `<ul class="opp">${others.map(id => { const s = view.seats.find(s => s.id === id) || {}, n = t.counts[id]; return `<li class="${t.turn === id ? 'now' : ''}"><b>${esc(s.name)}</b><span class="backs" role="img" aria-label="${+n} cards">${'<i></i>'.repeat(Math.min(6, +n || 0))}</span><small>${tot[id]} points${s.auto ? ', computer playing' : !s.on && !s.bot ? ', away' : ''}</small></li>`; }).join('')}${out.map(s => `<li class="gone"><b>${esc(s.name)}</b><small>Out</small></li>`).join('')}</ul>
<section class="cloth"><p class="say">${esc(moveText())}</p><div class="mid2"><div><${taking ? 'button data-o="deck"' : 'div'} class="deck ${taking ? 'go' : ''}" aria-label="Deck, ${+t.deck} cards"><span>${+t.deck}</span></${taking ? 'button' : 'div'}><small>Deck</small></div><div class="lastw"><div class="last">${t.last.length ? '' : '<span class="slot"></span>'}${t.last.map(c => taking ? card(c, 'button', `data-o="from" data-v="${esc(c)}"`, 'go') : card(c)).join('')}</div><small>${t.last.length > 1 ? 'Last put down, take any one' : t.last.length ? 'Last put down' : 'Nothing down yet'}</small></div></div></section>
${R && ts && !ts.on && !ts.bot && !ts.auto ? `<div class="row"><span class="grow">${esc(turnName)} is away.</span><button class="line" data-o="auto" data-v="${esc(t.turn)}">Let the computer play</button></div>` : ''}
${inn ? `<section class="me"><div class="row"><h2 class="grow">${mine ? taking ? 'Now take a card' : 'Your turn' : esc(turnName) + "'s turn"}</h2><p class="pts"><b class="num">${pts}</b> in hand, ${tot[view.you]} total</p></div>
<div class="myhand">${order(t.hand).map(c => card(c, 'button', `data-o="pick" data-v="${esc(c)}" aria-pressed="${sel.has(c)}"${taking ? ' disabled' : ''}`, (sel.has(c) ? 'up ' : '') + (c === fresh ? 'new' : ''))).join('')}</div>
<p class="onote" role="status">${esc(note || status() || (taking ? t.last.length ? 'Tap the deck, or a card that was put down.' : 'Tap the deck to draw.' : mine && cards.length && !can ? 'Pick matching cards, or 3 or more in a row of one suit.' : mine && !cards.length ? 'Pick what to put down.' : ''))}</p>
${mine ? `<div class="row acts">${taking ? '<button class="line grow big" data-o="undo">Change cards</button>' : `${pts <= g.rules.callMax ? `<button class="line big" data-o="call">Call with ${pts}</button>` : ''}<button class="gold grow big" data-o="down"${can ? '' : ' disabled'}>${cards.length > 1 ? `Put down ${cards.length} cards` : 'Put down'}</button>`}</div>` : ''}</section>` : `<p class="onote" role="status">${esc(status() || "You're out, but you can keep watching.")}</p>`}
<button class="line leave" data-o="leave">${R ? 'End the game for everyone' : 'Leave the game'}</button>`;
  };
  const reveal = () => {
    const t = view.t, g = view.g, s = H.tally(g), row = s.rows.at(-1), r = g.rounds.at(-1), over = view.phase === 'over', c = nameOf(r.caller);
    const line = row.ok ? `${c} called with ${r.hands[r.caller]} and won the round.` : `${c} called with ${r.hands[r.caller]} and was dhumalled by ${list(row.beat.map(p => p.name))}.`;
    const extra = [row.reset?.length && `${list(row.reset.map(p => p.name))} hit ${g.rules.limit} exactly and reset to ${g.rules.reset}.`, ...t.order.filter(id => s.out[id] === g.rounds.length - 1).map(id => `${nameOf(id)} is out.`), !over && `${nameOf(view.starter)} goes first next round.`].filter(Boolean).join(' ');
    return `<section class="win"><h2>${over ? `${esc(list(s.win.map(p => p.name)))} ${s.win.length > 1 ? 'win' : 'wins'} the game` : `Round ${g.rounds.length}`}</h2><p style="margin-bottom:0">${esc(line + ' ' + extra)}</p></section>
<section>${[...t.order].sort((a, b) => r.hands[a] - r.hands[b]).map(id => `<div class="panel rv"><div class="row"><h3 class="grow">${esc(nameOf(id))}</h3><span><b class="num">+${row.pts[id]}</b> <small>${s.tot[id]} total</small></span></div><div class="small">${order(t.hands?.[id] || []).map(c => card(c)).join('')}<small>${+r.hands[id]} in hand</small></div></div>`).join('')}</section>
<p class="onote" role="status">${esc(note || status())}</p>${over ? R ? '<button class="gold big full" data-o="again">Play again</button>' : '<p>The host can start another game.</p>' : '<button class="gold big full" data-o="next">Deal the next round</button>'}<button class="line" data-o="leave">${R ? 'Close the room' : 'Leave the room'}</button>`;
  };
  let mode = '';
  const draw = () => {
    if (!shown || !box) return;
    const m = !sess ? 'entry' : !view ? 'wait' : view.phase === 'lobby' ? 'lobby' + view.code : view.phase === 'play' ? 'play' : 'reveal';
    if (m === 'entry' && mode === m && box.querySelector('#o-name')) { box.querySelector('.onote').textContent = note; return; }
    if (m.startsWith('lobby')) { if (mode !== m || !document.getElementById('o-seats')) box.innerHTML = lobby(); mode = m; return patchLobby(); }
    const was = mode, f = document.activeElement, key = box.contains(f) && f.dataset.o ? `[data-o="${f.dataset.o}"]${f.dataset.v ? `[data-v="${f.dataset.v}"]` : ''}` : '';
    mode = m;
    box.innerHTML = m === 'entry' ? entry() : m === 'wait' ? `<section class="panel"><h2>Joining ${esc(sess.code)}</h2><p>${esc(status() || 'Found it. Taking a seat.')}</p><p>Check that the code is right and that the host has the app open.</p><button class="line" data-o="leave">Cancel</button></section>` : m === 'play' ? table() : reveal();
    if (key) box.querySelector(key)?.focus({ preventScroll: true });
    if (was !== m) scrollTo(0, 0);
  };
  const name = () => { const n = document.getElementById('o-name').value.trim(); if (!n) { note = 'Enter your name first.'; draw(); document.getElementById('o-name').focus(); return ''; } try { localStorage.setItem('dhumal-name', n); } catch { } return n; };
  const Act = {
    create() { const n = name(); if (!n) return; note = ''; sess = { role: 'host', code: newCode(), name: n }; R = { code: sess.code, v: 1, m: 1, phase: 'lobby', seats: [], g: null, t: null, starter: null }; addSeat(n, null); view = null; take(viewFor('p0')); startHost(); awake(); },
    join() {
      const n = name(); if (!n) return;
      const c = document.getElementById('o-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (c.length !== 5) { note = 'The room code has 5 letters and numbers.'; return draw(); }
      note = ''; view = null; sess = { role: 'guest', code: c, name: n, tok: N.hex(16) }; save(); startGuest(); awake(); draw();
    },
    async share(v, b) {
      const url = location.href.split('#')[0] + '#join-' + view.code, text = `Join my Dhumal game. Room code: ${view.code}`;
      try { if (navigator.share) return await navigator.share({ title: 'Dhumal', text, url }); } catch (e) { if (e.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(text + '\n' + url); b.textContent = 'Copied'; } catch { b.textContent = 'Share the code instead'; }
    },
    level(v) { const s = seat(v); if (s?.bot) { s.level = s.level === 'hard' ? 'normal' : 'hard'; sync(); } },
    bot(v) { const used = R.seats.map(s => s.name); addSeat(['Maya', 'Kiran', 'Sita', 'Ramesh', 'Gita', 'Hari', 'Anu'].find(n => !used.includes(n)) || 'Computer', null, v); sync(); },
    kick(v) { const s = seat(v); if (s?.tok) { kicked.add(s.tok); const p = peers.get(s.tok); if (p) net?.send(p.p, { t: 'no', why: 'The host removed you from this room.' }); peers.delete(s.tok); } R.seats = R.seats.filter(q => q !== s); sync(); },
    begin() { if (R.seats.length > 1) begin(); }, again() { R.phase = 'lobby'; R.t = R.g = null; R.seats = R.seats.filter(s => !s.auto); sync(true); },
    auto(v) { const s = seat(v); if (s && !s.on) { s.auto = true; sync(true); } },
    pick(v) { sel.has(v) ? sel.delete(v) : sel.add(v); note = ''; draw(); },
    down() { if (D.kind([...sel])) { taking = true; note = ''; draw(); } }, undo() { taking = false; draw(); },
    deck() { doIt({ k: 'play', cards: [...sel], take: 'deck' }); }, from(v) { doIt({ k: 'play', cards: [...sel], take: v }); },
    call() { doIt({ k: 'call' }); }, next() { doIt({ k: 'next' }); },
    leave(v, b) {
      if (view && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to confirm'; return; }
      const n = net; net = null;
      if (R) for (const p of peers.values()) n?.send(p.p, { t: 'closed' }); else n?.send({ t: 'bye', tok: sess.tok, n: N.hex(4) });
      setTimeout(() => n?.end(), 700); note = ''; end(); draw();
    }
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b && box?.contains(b)) { const v = b.dataset.v; Act[b.dataset.o](v, b); } });

  root.DhumalOnline = {
    init(h) {
      H = h;
      const m = /^#join-([A-Za-z0-9]{5})$/.exec(location.hash); if (m) joining = m[1].toUpperCase();
      try {
        const o = JSON.parse(localStorage.getItem(KEY));
        if (o?.sess) { sess = o.sess; if (sess.role === 'host' && o.R) { R = o.R; if (R.g) R.g = H.cleanGame(R.g.id, R.g); for (const s of R.seats) if (s.tok) s.on = false; view = null; take(viewFor('p0')); startHost(); } else if (sess.role === 'guest') startGuest(); else sess = null; }
      } catch { sess = R = null; }
      return !!(sess || joining);
    },
    get active() { return !!sess; },
    show(el) { box = el; if (!shown) { shown = true; mode = ''; } if (!el.dataset.online) { el.dataset.online = 1; mode = ''; el.innerHTML = ''; } draw(); awake(); },
    hide(el) { shown = false; delete el.dataset.online; }
  };
})(globalThis);
