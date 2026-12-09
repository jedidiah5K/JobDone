// Party simulation harness (Job, 9 Dec): paste into the preview console (http://localhost:8010) after the page loads.
// The real app plays "me"; scripted friends live in SIM.f. A fake server stands in for Supabase, so the real code paths
// (statSync, inboxPoll, partyPrune, saveWorkout, stampPost, the feed) run end to end. Dev only: never shipped.
// Helpers: SIM.boot(), SIM.friend(id, name), SIM.live(id, {v, n, sp, party}), SIM.done(id, {v, n}), SIM.post(id, body),
// SIM.poll(), SIM.start(), SIM.tick(k), SIM.finish(), SIM.snap(), SIM.calls.
(() => {
  const SIM = window.SIM = { f: {}, posts: [], calls: [], errs: [], seq: 100 };
  window.addEventListener('error', e => SIM.errs.push(String(e.message)));
  window.addEventListener('unhandledrejection', e => SIM.errs.push('promise: ' + String(e.reason && e.reason.message || e.reason)));
  const row = id => { const f = SIM.f[id]; return { id, n: f.n, card: { n: f.n, t: f.t || 'mono' }, stat: f.stat, at_gym: null }; };
  const q = { select() { return q; }, eq() { return q; }, order() { return q; }, like() { return q; }, maybeSingle() { return q; }, upsert() { return q; }, insert() { return q; }, delete() { return q; }, then(ok) { return Promise.resolve({ data: [], error: null }).then(ok); } };
  const ch = { on() { return ch; }, subscribe() { return ch; }, send() { return Promise.resolve(); } };
  const rpc = async (fn, a = {}) => {
    SIM.calls.push(fn);
    switch (fn) {
      case 'jobdone_stat': SIM.myStat = a.p; if (JSON.stringify(a.p).length * 1.45 > 2048) { SIM.errs.push('stat over 2 KB: ' + JSON.stringify(a.p).length); return { data: null, error: { message: 'Too big' } }; } return { data: null, error: null };
      case 'jobdone_friends_list': case 'jobdone_friends_live': return { data: Object.keys(SIM.f).map(row), error: null };
      case 'jobdone_feed': return { data: SIM.posts.filter(p => Date.now() - new Date(p.at) < 864e5).slice().reverse(), error: null };
      case 'jobdone_post': { const id = ++SIM.seq; SIM.posts.push({ id, user_id: USER.id, n: 'Me', kind: a.p_kind, body: a.p_body, photo: a.p_photo, at: new Date().toISOString(), reacts: {}, comments: [] }); return { data: id, error: null }; }
      case 'jobdone_post_delete': SIM.posts = SIM.posts.filter(p => p.id !== a.p_id); return { data: null, error: null };
      default: return { data: null, error: null };
    }
  };
  SIM.boot = async () => {
    startDemo(); await new Promise(r => setTimeout(r, 300)); document.querySelectorAll('.sheet-wrap').forEach(s => s.remove());
    DEMO = false; USER = { id: 'me', email: 'me@test.dev' }; S.profile.id = { on: true }; S.profile.so = { ...(S.profile.so || {}) };
    SB = { rpc: (fn, a) => (SIM.offline ? Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }) : rpc(fn, a)), from: () => q, channel: () => ch, removeChannel() {}, auth: { getSession: async () => ({ data: { session: { access_token: 'x' } } }), signOut: async () => ({}) } };
    FRIENDS = []; FEED = null; return 'booted';
  };
  SIM.friend = (id, n, t) => { SIM.f[id] = { n, t, stat: { d: today(), tr: [] } }; FRIENDS = Object.keys(SIM.f).map(row); return id; };
  SIM.live = (id, o = {}) => { const s = SIM.f[id].stat; s.lv = { party: o.party || ['me'], h: o.h || 'me', at: Date.now(), v: o.v || 0, n: o.n || 0, sp: o.sp || 'Push', xs: o.xs || ['Chest Fly'], ss: o.ss || [3], pt: o.pt || 0 }; };
  SIM.done = (id, o = {}) => { const s = SIM.f[id].stat; const p = (s.lv && s.lv.party) || ['me']; s.tr = [...(s.tr || []), (s.lv && s.lv.sp) || 'Push']; delete s.lv; s.pf = { d: today(), at: Date.now(), p: [id, ...p], v: o.v || 0, n: o.n || 0 }; };
  SIM.leave = id => { delete SIM.f[id].stat.lv; };
  SIM.post = (id, body, ago = 0) => { const p = { id: ++SIM.seq, user_id: id, n: SIM.f[id].n, kind: 'stamp', body, at: new Date(Date.now() - ago).toISOString(), reacts: {}, comments: [] }; SIM.posts.push(p); return p.id; };
  SIM.poll = async () => { FRIENDS = Object.keys(SIM.f).map(row); await inboxPoll(true); };
  SIM.start = async (i = 0) => { document.querySelector('.tab-start').click(); await new Promise(r => setTimeout(r, 300)); document.querySelectorAll('.sheet button')[i].click(); await new Promise(r => setTimeout(r, 300)); return !!A; };
  SIM.tick = k => { let c = 0; for (const e of A.ex) for (const s of e.sets) if (!s.done && c < k) { s.done = true; s.w = s.w || 40; s.r = s.r || 10; s.at = Date.now(); c++; } touchA(); return c; };
  SIM.finish = async () => { const id = A.id; saveWorkout(); await new Promise(r => setTimeout(r, 500)); return id; };
  SIM.snap = () => ({ toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), sheets: document.querySelectorAll('.sheet-wrap').length, cele: !!document.querySelector('.cele'), errs: SIM.errs.slice() });
})();
