// Monkey tester (Job, 10 Dec: "break every feature"). Load in the preview at /monkey.js, then:
//   await MK.run(500, 7)   -> taps random buttons on screen and in sheets, types junk into inputs,
//                             and returns every crash with the last taps that led to it.
// Skips things that leave the app or touch the server/account (sign out, delete account, reset, import, export).
(() => {
  const SKIP = /^(reset|signOut|delAccount|export|doImport|admin|admRefresh|setPassword|mfa|syncKey|feedback|fbInbox|testerGo|recoveryNew|a2hs|restPush|snap|photos|friendAdd|gymBuild|gymStarterSave|crewNew|idPhotoRm|guestSave|soundTest)$/;
  const JUNK = ['', '0', '-1', '999999', 'abc', '1e9', '12,5', '<b>x</b>', 'W'.repeat(300), '😀', '  ', 'NaN', '3.3.3'];
  let rnd = 1; const R = n => { rnd = (rnd * 16807) % 2147483647; return rnd % n; };
  const errs = [], log = [];
  const note = m => { const msg = String(m).slice(0, 300); if (!errs.some(e => e.msg === msg)) errs.push({ msg, after: log.slice(-6).join(' > ') }); };
  window.addEventListener('error', e => note(e.message));
  window.addEventListener('unhandledrejection', e => note('promise: ' + (e.reason && e.reason.message || e.reason)));
  const ce = console.error; console.error = (...a) => { note('console: ' + a.map(x => x && x.message || x).join(' ')); ce.apply(console, a); };
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.disabled && !el.closest('[inert]'); };
  const pool = () => {
    const root = [...document.querySelectorAll('#sheets .sheet-wrap:not(.out)')].pop() || document;
    return [...root.querySelectorAll('[data-a], button, input, select, textarea, .tab')].filter(el => visible(el) && !SKIP.test(el.dataset.a || '') && !(el.type === 'file') && !el.classList.contains('scrim'));
  };
  async function step() {
    const p = pool(); if (!p.length) { log.push('[stuck]'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); if (typeof closeSheet === 'function') closeSheet(); await new Promise(r => setTimeout(r, 15)); return; }
    const el = p[R(p.length)], tag = el.dataset.a || el.id || el.tagName.toLowerCase();
    try {
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        if (el.type === 'checkbox' || el.type === 'radio') el.click();
        else { el.value = JUNK[R(JUNK.length)]; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
        log.push(tag + '=' + JSON.stringify(el.value).slice(0, 12));
      } else if (el.tagName === 'SELECT') { if (el.options.length) { el.selectedIndex = R(el.options.length); el.dispatchEvent(new Event('change', { bubbles: true })); } log.push(tag + '[sel]'); }
      else { log.push(tag + (el.dataset.k ? ':' + String(el.dataset.k).slice(0, 10) : '')); el.click(); }
    } catch (e) { note(e.message); }
    await new Promise(r => setTimeout(r, 15));
    const txt = (document.querySelector('#app')?.innerText || '') + ' ' + (document.querySelector('#sheets')?.innerText || '');
    const bad = txt.match(/.{0,30}(NaN|undefined|\[object Object\]|Infinity|null).{0,30}/);
    if (bad) note('text: ' + bad[0].replace(/\s+/g, ' '));
    if (R(25) === 0 && typeof closeSheet === 'function') { closeSheet(); log.push('[close]'); }
    if (R(60) === 0) { log.push('[back]'); try { history.back(); } catch (e) {} }
  }
  window.MK = {
    errs, log, pool,
    async run(n = 300, seed = 1) {
      rnd = seed; const t0 = Date.now();
      window.alert = window.confirm = () => true; window.prompt = () => 'x';
      // never save or share files on the tester's computer (Job, 10 Dec: it kept opening Save dialogs)
      const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download || /^blob:|^data:/.test(this.href)) { log.push('[download blocked]'); return; } return ac.call(this); };
      try { navigator.share = undefined; navigator.canShare = () => false; } catch (e) {}
      window.showSaveFilePicker = undefined;
      for (let i = 0; i < n && Date.now() - t0 < 38000; i++) await step();
      return { taps: log.length, errs: errs.slice() };
    },
    reset() { errs.length = 0; log.length = 0; },
  };
})();
