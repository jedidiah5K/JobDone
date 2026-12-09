// Self-check (Job, 9 Dec): someone who leaves a party gets no Join/Rejoin until they're invited again.
// Run: node tests/party_rejoin_check.js
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
const pick = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const code = pick('const liveOf =', '// Party in the workout header');
const store = {};
const localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
const banner = friends => new Function('localStorage', 'GAME_ON', 'HOSTED', 'USER', 'FRIENDS', 'partyIds', 'esc', 'plural', code + '; return joinBanner();')(
  localStorage, true, true, { id: 'leo' }, friends, () => [], s => String(s), (n, w) => n + ' ' + w + (n === 1 ? '' : 's'));
const job = pt => [{ id: 'job', card: { n: 'Job' }, stat: { lv: { party: ['leo', 'mia'], h: 'job', sp: 'Pull', n: 4, pt, at: Date.now() } } }];

const t0 = Date.now() - 60e3;
assert.ok(banner(job(t0)).includes('Join'), 'invited: Join shows');
store['jd-ptleft'] = JSON.stringify([{ id: 'job', at: Date.now() - 1000 }]); // Leo left
assert.strictEqual(banner(job(t0)), '', 'left: no Join, no Rejoin while Job still lists him');
assert.ok(!banner(job(t0)).includes('Rejoin'), 'never says Rejoin');
assert.ok(banner(job(Date.now())).includes('Join'), 'Job invites him again: Join shows');
store['jd-ptleft'] = JSON.stringify(['job']); // the old format (just ids) is ignored, not a crash
assert.ok(banner(job(t0)).includes('Join'), 'old saved format is dropped');
store['jd-ptleft'] = JSON.stringify([{ id: 'job', at: Date.now() }]);
banner([{ id: 'job', card: { n: 'Job' }, stat: {} }]); // Job's party ended
assert.strictEqual(JSON.parse(store['jd-ptleft']).length, 0, 'forgotten once the party ends');
// the host never adds someone who left back on their own
assert.ok(/!\(A\.gone \|\| \[\]\)\.some\(g => g\.id === f\.id\) && \(A\.pcodeUntil/.test(src), 'only a party code brings people in by itself');
console.log('party rejoin check: ok');
