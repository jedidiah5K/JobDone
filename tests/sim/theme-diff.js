// Theme diff (Job, 10 Dec: "look for changes of alignment / placement / pixels when changing themes").
// Load in the preview (/tdiff.js), then: await TD.run() → list of elements whose box moves or resizes between themes.
// Agent is the reference; every other theme should put each element in the same place at the same size.
(() => {
  const THEMES = ['mono', 'cliffs', 'climb', 'spidey'];
  const PAGES = [['today'], ['splits'], ['friends'], ['progress', 'body'], ['progress', 'strength'], ['progress', 'volume'], ['progress', 'insights'], ['progress', 'history'], ['me']];
  // pushed pages: built when run() starts, from the demo data
  const inner = () => { const sp = S.splits.find(x => !x.archived), w = Object.values(S.workouts).filter(x => !x.skipped).sort((a, b) => b.date < a.date ? -1 : 1)[0];
    return [['progress', null, { v: 'idcard' }], ['progress', null, { v: 'rewards' }], ['splits', null, sp && { v: 'split', id: sp.id }], ['splits', null, sp && { v: 'splitEdit', id: sp.id }],
      ['progress', null, sp && sp.ex[0] && { v: 'exercise', name: sp.ex[0].name }], ['progress', null, { v: 'weights' }], ['progress', null, { v: 'compare' }], ['today', null, w && { v: 'workout', id: w.id }],
      ...ME_GROUPS.map(g => ['me', null, { v: 'set', k: g[0] }]), ['progress', null, { v: 'report', ym: reportMonths()[1] || reportMonths()[0] }], ['live', null, sp && { v: 'live' }]].filter(p => p[2]); };
  const SEL = '.cell, .check, tr, .card, .li, .btn, button, h1, h2, h3, .eyebrow, .seg, input, .kpi, .tabbar, .tab, .ring, .chart, .st-card, .cal, .id-card';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const path = el => { const p = []; for (let e = el; e && e.id !== 'app' && e !== document.body; e = e.parentElement) p.unshift(e.tagName + ':' + [...e.parentElement.children].indexOf(e)); return p.join('>'); };
  async function snap(page) {
    if (page[0] !== 'live') { NAV.tab = page[0]; NAV.stack = page[2] ? [page[2]] : []; } if (page[1]) NAV.prog = page[1]; render(); await wait(250); scrollTo(0, 0);
    const out = {}; for (const el of document.querySelectorAll(SEL)) { if (el.closest('.sheet-wrap, #recap, #bg')) continue; const r = el.getBoundingClientRect(); if (!r.width && !r.height) continue;
      out[path(el)] = { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, c: (el.className && el.className.baseVal == null ? el.className : '').toString().slice(0, 40), t: (el.textContent || '').trim().slice(0, 30) }; }
    return out;
  }
  async function run(tol = 1) {
    const keep = theme(), res = [], still = document.createElement('style'); // entry animations would read as moves
    still.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }'; document.head.appendChild(still);
    for (const page of [...PAGES, ...inner()]) { if (page[0] === 'live' && !A) startWorkout(page[2] && S.splits.find(x => !x.archived).id); const name = page[2] ? page[2].v + (page[2].k ? ':' + page[2].k : '') : page.filter(Boolean).join('/');
      const shots = {}; for (const k of THEMES) { S.profile.theme = k; applyTheme(k); shots[k] = await snap(page); }
      const ref = shots.mono;
      for (const k of THEMES.slice(1)) for (const [p, a] of Object.entries(ref)) { const b = shots[k][p];
        if (!b) { res.push({ page: name, theme: k, el: a.c || p, t: a.t, what: 'missing' }); continue; }
        const d = ['x', 'y', 'w', 'h', 'r'].filter(q => Math.abs(a[q] - b[q]) > tol).map(q => `${q} ${a[q]}→${b[q]}`);
        if (d.length) res.push({ page: name, theme: k, el: a.c || p, t: a.t, what: d.join(' ') }); }
    }
    A = null; REST = null; still.remove(); S.profile.theme = keep; applyTheme(keep); NAV.tab = 'today'; NAV.prog = 'body'; render();
    return res;
  }
  window.TD = { run };
})();
