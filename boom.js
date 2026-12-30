// The big moment when a caller gets dhumalled, and a small one for a good call.
(root => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  let el, timer;
  const clear = () => { clearTimeout(timer); el?.remove(); el = null; };
  const show = (html, cls, ms) => {
    clear();
    el = document.createElement('div'); el.className = 'boom ' + cls; el.setAttribute('role', 'status'); el.innerHTML = html;
    el.addEventListener('click', clear); document.body.append(el); timer = setTimeout(clear, ms);
  };
  document.addEventListener('keydown', e => { if (el && ['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); clear(); } }, true);
  const row = (h, at) => `<div class="bh"><p>${esc(h.name)} <b class="num">${+h.sum}</b></p>${h.cards?.length ? `<div>${h.cards.map((c, i) => `<span class="fl" style="animation-delay:${at + i * .09}s">${c}<i class="bk"></i></span>`).join('')}</div>` : ''}</div>`;
  root.DhumalBoom = {
    clear,
    // again: the caller was also dhumalled in the round before.
    // you: 'caller', 'catcher' or ''. caller and by: { name, sum, cards: [html] }. names: everyone who did the catching.
    caught({ caller, by, names, points, you, again }) {
      const head = you === 'caller' ? 'You got dhumalled!' : you === 'catcher' ? `You dhumalled ${caller.name}!` : `${names} dhumalled ${caller.name}!`;
      show(`<div class="bin">${row(caller, .15)}${row(by, .75)}<p class="stamp">DHUMAL!</p><h2>${esc(head)}</h2><p class="hit num">+${+points}</p>${again ? `<p class="shame">${you === 'caller' ? 'You bring dishonor to your family' : esc(caller.name) + ' brings dishonor to their family'}</p>` : ''}<small>Tap to continue</small></div>`, you === 'caller' ? 'bad hurt' : 'bad', again ? 7500 : 5200);
      if (you === 'caller') setTimeout(() => { try { navigator.vibrate?.([120, 60, 220]); } catch { } }, 1400);
    },
    won(name, you) { show(`<p class="ok">${you ? 'You win' : esc(name) + ' wins'} the round</p>`, 'good', 1700); }
  };
})(globalThis);
