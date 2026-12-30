// The rules of Dhumal, with no screen or network code. Runs in the browser and in Node.
// A card is a suit letter and a rank, such as S1 (ace of spades) or D13. Jokers are X1 and X2.
(root => {
  const HAND = 4; // cards dealt to each player
  const suit = c => c[0], rank = c => suit(c) === 'X' ? 0 : +c.slice(1);
  const value = (c, face = [11, 12, 13]) => { const r = rank(c); return r > 10 ? face[r - 11] : r; };
  const sum = (cards, face) => cards.reduce((a, c) => a + value(c, face), 0);
  const rnd = n => { // even odds for every number below n
    const b = new Uint32Array(1), top = Math.floor(2 ** 32 / n) * n;
    do root.crypto.getRandomValues(b); while (b[0] >= top);
    return b[0] % n;
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const newDeck = () => { const d = ['X1', 'X2']; for (const s of 'SHDC') for (let r = 1; r < 14; r++) d.push(s + r); return d; };

  // What a group of cards is: 'set', 'run' or null when it can't be put down.
  const kind = cards => {
    if (!cards.length || new Set(cards).size < cards.length) return null;
    if (cards.length <= 4 && cards.every(c => rank(c) === rank(cards[0]))) return 'set';
    const real = cards.filter(c => suit(c) !== 'X'), rs = real.map(rank);
    if (cards.length < 3 || !real.length || new Set(rs).size < rs.length || real.some(c => suit(c) !== suit(real[0]))) return null;
    return Math.max(...rs) - Math.min(...rs) < cards.length ? 'run' : null;
  };

  // Lay a run out in order, with jokers in the places they stand for.
  const arrange = cards => {
    const byRank = [...cards].sort((a, b) => rank(a) - rank(b));
    if (kind(cards) !== 'run') return byRank;
    const jokers = byRank.filter(c => suit(c) === 'X'), out = [];
    for (const c of byRank.filter(c => suit(c) !== 'X')) {
      while (out.length && out.at(-1).r + 1 < rank(c)) out.push({ c: jokers.pop(), r: out.at(-1).r + 1 });
      out.push({ c, r: rank(c) });
    }
    while (jokers.length) out.at(-1).r < 13 ? out.push({ c: jokers.pop(), r: out.at(-1).r + 1 }) : out.unshift({ c: jokers.pop(), r: out[0].r - 1 });
    return out.map(x => x.c);
  };

  // t is the table: { order, start, turn, hands, deck, pile, last, move }
  const after = (order, id) => { const i = order.indexOf(id); return [...order.slice(i + 1), ...order.slice(0, i + 1)]; };
  const deal = (order, start) => {
    const t = { order, start, turn: start, hands: {}, deck: shuffle(newDeck()), pile: [], last: [], move: null };
    const seats = [start, ...after(order, start).slice(0, -1)];
    for (const id of order) t.hands[id] = [];
    for (let i = 0; i < HAND; i++) for (const id of seats) t.hands[id].push(t.deck.pop());
    // Nothing is face up yet, so the first player has to draw from the deck.
    return t;
  };
  // Put cards down, then take one: 'deck', or one of the cards the previous player put down.
  const play = (t, id, cards, take) => {
    if (t.turn !== id) throw Error("It isn't your turn.");
    if (!Array.isArray(cards) || !cards.every(c => t.hands[id].includes(c)) || !kind(cards)) throw Error("Those cards can't go down together.");
    if (take !== 'deck' && !t.last.includes(take)) throw Error('That card is gone.');
    const down = arrange(cards), hand = t.hands[id].filter(c => !cards.includes(c));
    t.pile.push(...t.last.filter(c => c !== take));
    if (take === 'deck') {
      if (!t.deck.length) { t.deck = shuffle(t.pile); t.pile = []; }
      hand.push(t.deck.pop());
    } else hand.push(take);
    // Cards taken from the table are public: everyone saw who picked them up.
    const known = t.known ||= {};
    known[id] = (known[id] || []).filter(c => !cards.includes(c));
    if (take !== 'deck') known[id].push(take);
    t.turns = (t.turns || 0) + 1;
    t.hands[id] = hand; t.last = down; t.move = { by: id, cards: down, took: take };
    t.turn = after(t.order, id)[0];
  };
  // Who starts next: the caller if the call was good, else the lowest hand, nearest after the caller.
  const winner = (t, caller, ok, face) => {
    if (ok) return caller;
    const low = Math.min(...t.order.map(id => sum(t.hands[id], face)));
    return after(t.order, caller).find(id => sum(t.hands[id], face) === low);
  };

  // A simple computer player.
  const think = (t, id, rules, face) => {
    const h = t.hands[id], s = sum(h, face);
    if (s <= rules.callMax && (s <= 3 || rnd(10) < 6)) return { k: 'call' };
    let best = null;
    for (let m = 1; m < 1 << h.length; m++) {
      const cards = h.filter((_, i) => m >> i & 1);
      if (!kind(cards)) continue;
      const rest = h.filter(c => !cards.includes(c)), left = sum(rest, face);
      for (const take of ['deck', ...t.last]) {
        const cost = left + (take === 'deck' ? 6.5 : rest.some(c => rank(c) === rank(take)) ? value(take, face) * .3 : value(take, face)) + cards.filter(c => suit(c) === 'X').length * 3;
        if (!best || cost < best.cost) best = { cost, k: 'play', cards, take };
      }
    }
    return { k: 'play', cards: best.cards, take: best.take };
  };

  // Every way of putting cards down from a hand, with what is left.
  const plays = h => {
    const out = [];
    for (let m = 1; m < 1 << h.length; m++) { const cards = h.filter((_, i) => m >> i & 1); if (kind(cards)) out.push({ cards, rest: h.filter((_, i) => !(m >> i & 1)) }); }
    return out;
  };
  // A stronger computer player. It uses only what a person at the table could know:
  // its own hand, what has been put down, how many cards others hold and which ones they picked up.
  const TUNE = { now: .12, next: .88, gift: .2, call: .45 };
  const thinkHard = (t, id, rules, face, K = TUNE) => {
    const h = t.hands[id], mine = sum(h, face), foes = t.order.filter(p => p !== id), known = p => (t.known?.[p] || []).filter(c => t.hands[p].includes(c));
    const gone = new Set([...h, ...t.pile, ...t.last, ...foes.flatMap(known)]);
    const unseen = newDeck().filter(c => !gone.has(c)), vals = unseen.map(c => value(c, face));
    if (mine <= rules.callMax) {
      // Guess the other hands many times over and call only when it usually holds up.
      const pick = Math.min(3, 1 + Math.floor((t.turns || 0) / t.order.length / 2)), N = 300; // hands get lower as the round goes on
      let good = 0;
      for (let n = 0; n < N; n++) good += foes.every(p => {
        const k = known(p); let s = sum(k, face);
        for (let i = t.hands[p].length - k.length; i > 0; i--) { let v = 99; for (let j = 0; j < pick; j++) v = Math.min(v, vals.length ? vals[rnd(vals.length)] : 6); s += v; }
        return rules.tieFails ? s > mine : s >= mine;
      });
      if (good / N >= K.call) return { k: 'call' };
    }
    // How good a hand is: its points now, and the points left after the best cards go down next turn.
    const worth = x => K.now * sum(x, face) + K.next * Math.min(...plays(x).map(p => sum(p.rest, face)));
    const next = after(t.order, id)[0], held = known(next);
    let best = null;
    for (const { cards, rest } of plays(h)) {
      // Avoid handing the next player a low card, or a match for one they picked up.
      const gift = K.gift * Math.max(...cards.map(c => Math.max(0, 5 - value(c, face)) + (held.some(k => rank(k) === rank(c)) ? 4 : 0)));
      for (const take of ['deck', ...t.last]) {
        const w = take === 'deck' ? (unseen.length ? unseen.reduce((a, c) => a + worth([...rest, c]), 0) / unseen.length : 6) : worth([...rest, take]);
        if (!best || w + gift < best.cost) best = { cost: w + gift, cards, take };
      }
    }
    return { k: 'play', cards: best.cards, take: best.take };
  };

  root.Dhumal = { suit, rank, value, sum, rnd, kind, arrange, newDeck, deal, play, winner, think, thinkHard };
})(globalThis);
