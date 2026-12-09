// UI break harness (break test, 9 Dec): load in the preview after the page loads. Dev only: never shipped.
// UIB.worst() loads the demo with worst-case names and numbers; await UIB.scan() checks every main page at text size 1 and 1.25
// and lists anything that runs off the screen edge or gets clipped.
(() => {
  const W = ms => new Promise(r => setTimeout(r, ms));
  const UIB = window.UIB = {};
  UIB.worst = async () => {
    startDemo(); await W(700); document.querySelectorAll('.sheet-wrap').forEach(s => s.remove());
    const longSp = 'Upper Body Hypertrophy (Heavy)', longEx = 'Single-Arm Cable Lateral Raise (Behind Back)';
    S.profile.name = 'Aleksandra Wiśniewska-Kowalczyk'; S.splits[0].name = longSp; S.splits[0].ex[1].name = longEx; S.splits[1].name = 'Jo';
    for (const w of Object.values(S.workouts)) if (w.splitId === S.splits[0].id) { w.splitName = longSp; if (w.ex[1]) w.ex[1].name = longEx; w.ex[0].sets[0].w = 1000; w.ex[0].sets[0].r = 12; }
    invalidate(); render(); return 'worst loaded';
  };
  UIB.ovf = () => {
    const vw = innerWidth, bad = [], root = document.querySelector('#app');
    for (const el of root.querySelectorAll('*')) {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.position === 'fixed') continue;
      if (r.right > vw + 1 || r.left < -1) {
        let p = el.parentElement, clipped = false;
        while (p && p !== root && p.id !== 'screen') { if (getComputedStyle(p).overflowX !== 'visible') { clipped = true; break; } p = p.parentElement; }
        if (!clipped) bad.push(`off-edge ${String(el.className || el.tagName).slice(0, 30)} "${(el.innerText || '').slice(0, 30).replace(/\n/g, ' ')}" ${Math.round(r.left)}..${Math.round(r.right)}`);
      }
    }
    const sc = document.querySelector('#screen'); if (sc && sc.scrollWidth > sc.clientWidth + 1) bad.unshift(`SCREEN scrolls sideways ${sc.scrollWidth}>${sc.clientWidth}`);
    return [...new Set(bad)].slice(0, 8);
  };
  UIB.views = () => {
    const sp = S.splits[0], wk = Object.values(S.workouts).filter(w => w.splitId === sp.id).sort((a, b) => a.date < b.date ? 1 : -1)[0];
    return [['today', { tab: 'today' }], ['splits', { tab: 'splits' }], ['friends', { tab: 'friends' }], ['me', { tab: 'me' }],
      ...['body', 'strength', 'volume', 'insights', 'history'].map(p => ['prog-' + p, { tab: 'progress', prog: p }]),
      ['split', { tab: 'splits', stack: [{ v: 'split', id: sp.id }] }], ['splitEdit', { tab: 'splits', stack: [{ v: 'splitEdit', id: sp.id }] }],
      ['exercise', { tab: 'progress', stack: [{ v: 'exercise', name: sp.ex[1].name }] }], ['workout', { tab: 'progress', stack: [{ v: 'workout', id: wk.id }] }],
      ['weights', { tab: 'me', stack: [{ v: 'weights' }] }], ['rewards', { tab: 'me', stack: [{ v: 'rewards' }] }]];
  };
  UIB.scan = async () => {
    const res = {};
    for (const ts of [1, 1.25]) {
      S.profile.ts = ts; applyTextSize();
      for (const [k, n] of UIB.views()) { NAV = { tab: n.tab, stack: n.stack || [], prog: n.prog || 'body', range: '6M' }; render(); await W(120); const b = UIB.ovf(); if (b.length) res[k + '@' + ts] = b; }
    }
    S.profile.ts = 1; applyTextSize(); NAV = { tab: 'today', stack: [], prog: 'body', range: '6M' }; render();
    return Object.keys(res).length ? res : 'clean';
  };
})();
