// Self-check (break test, 9 Dec): a damaged or hand-edited backup is cleaned before it reaches the account.
// Run: node tests/backup_check.js
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
const code = src.slice(src.indexOf('function stateFromBackup'), src.indexOf('function logFromCsvList'));
const freshState = () => ({ profile: { name: '', unit: 'kg', stepGoal: 10000, weeklyTarget: 4, defaultRest: 300 }, splits: [], rotation: [], customEx: [], setup: {}, weights: {}, steps: {}, workouts: {} });
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const restore = new Function('freshState', 'addDays', 'today', 'S', code + '; return stateFromBackup;')(freshState, addDays, () => '2026-12-09', null);

const st = restore({
  workouts: {
    a: { date: '2026-12-01', splitName: '  Push  ', ex: [{ name: 'X'.repeat(300), sets: [{ w: '<img>', r: 'abc' }, { w: 1e12, r: -5 }, null, 's', { w: '60', r: '8' }] }, { name: ' ', sets: [] }] },
    future: { date: '2099-01-01', ex: [] },
  },
  splits: [{ id: 'p', name: 'Push', ex: [null, { name: 'Curl' }] }, null, { id: 'z', name: 'Bad', ex: 'nope' }],
  rotation: ['p', 'z', 'ghost'], customEx: [], setup: {},
  weights: { '2026-12-01': 'heavy', '2026-12-02': { w: 81 }, '2099-01-01': { w: 80 } },
  steps: { '2026-12-01': -500, '2026-12-03': 8000 },
  profile: { unit: 'stone', defaultRest: 'abc', weeklyTarget: 99, name: 'Al' },
});
const w = st.workouts.a;
assert.strictEqual(w.splitName, 'Push');
assert.strictEqual(w.ex.length, 1, 'blank lift dropped');
assert.strictEqual(w.ex[0].name.length, 40, 'long names capped');
assert.deepStrictEqual(w.ex[0].sets.map(s => [s.w, s.r]), [[null, null], [null, null], [60, 8]], 'null and junk sets cleaned');
assert.ok(!st.workouts.future, 'future workouts dropped');
assert.deepStrictEqual(st.splits.map(s => s.id), ['p'], 'broken splits dropped');
assert.deepStrictEqual(st.splits[0].ex.map(e => e.name), ['Curl']);
assert.deepStrictEqual(st.rotation, ['p'], 'rotation only keeps real splits');
assert.deepStrictEqual(Object.keys(st.weights), ['2026-12-02']);
assert.deepStrictEqual(st.steps, { '2026-12-03': 8000 });
assert.strictEqual(st.profile.unit, 'kg');
assert.strictEqual(st.profile.defaultRest, 300);
assert.strictEqual(st.profile.weeklyTarget, 4);
assert.strictEqual(restore({ workouts: { a: { date: 'x' } }, splits: [], rotation: [], customEx: [], setup: {}, weights: {}, steps: {}, profile: {} }), null, 'another app’s file is refused');
console.log('backup_check ok');
