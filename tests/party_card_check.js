// Self-check (Job, 9 Dec): a friend who finishes and posts first still shows on the host's card when the host posts.
// Run: node tests/party_card_check.js
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
const line = s => src.split('\n').find(l => l.startsWith(s));
const all = new Function('A', line('const partyAll =') + '; return partyAll();');
const rows = new Function('w', 'vol', src.slice(src.indexOf('function teamRows'), src.indexOf('function recapData')) + '; return teamRows(w, vol);');
const sam = { id: 'sam', n: 'Sam Lee', in: 1, v: 3200, s: 12 };
const P = all({ party: [{ id: 'mia', n: 'Mia', in: 1, v: 900, s: 6 }], gone: [sam] }); // Sam finished first
assert.deepStrictEqual(P.map(p => p.id), ['mia', 'sam'], 'friend who finished first is still in the team');
assert.ok(/const P = partyAll\(\);\s*if \(A\.gym\) w\.gym = A\.gym; if \(P\.length\) \{ w\.party = P\.map/.test(src), 'the saved workout uses everyone who trained');
const t = rows({ party: P.map(({ id, n, v, s }) => ({ id, n, v, s })) }, 1000);
assert.deepStrictEqual(t.rows.map(r => r.n), ['Sam', 'You', 'Mia'], 'host card lists Sam');
assert.deepStrictEqual(all({ party: [], gone: [{ id: 'x', n: 'X' }] }), [], 'someone who left before a set is not on the card');
console.log('party card check: ok');
