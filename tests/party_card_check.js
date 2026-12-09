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
assert.ok(/const P = partyAll\(\)\.filter\(m => \{[^\n]*return m\.in \|\| \+m\.s > 0 \|\| liveOf\(f\) \|\| pfOf\(f\); \}\);\s*if \(A\.gym\) w\.gym = A\.gym; if \(P\.length\) \{ w\.party = P\.map/.test(src), 'the saved workout uses everyone who trained, not people who never joined');
// two parties with the same friends on one day stay apart (their workouts didn't overlap)
{ const fd = new Function('postOne', 'USER', 'PO_OPEN', 'esc', 'reportError', src.slice(src.indexOf('const piOf ='), src.indexOf('function postHTML(p) {')) + '; return feedHTML;')(p => `[${p.id}]`, { id: 'job' }, new Set(), x => x, () => {});
  const T = h => Date.UTC(2026, 11, 9, h), po = (id, u, h0, h1) => ({ id, user_id: u, kind: 'stamp', at: new Date(T(h1)).toISOString(), body: { pi: ['job', 'sam'], s0: T(h0) } });
  assert.strictEqual(fd([po(4, 'sam', 17, 18), po(3, 'job', 17, 18), po(2, 'sam', 8, 9), po(1, 'job', 8, 9)]).match(/po-group/g).length, 2, 'morning and evening parties are two cards'); }
const t = rows({ party: P.map(({ id, n, v, s }) => ({ id, n, v, s })) }, 1000);
assert.deepStrictEqual(t.rows.map(r => r.n), ['Sam', 'You', 'Mia'], 'host card lists Sam');
assert.deepStrictEqual(all({ party: [], gone: [{ id: 'x', n: 'X' }] }), [], 'someone who left before a set is not on the card');

// bodyweight-only friend (0 kg) stays, with sets
const bw = rows({ party: [{ id: 'leo', n: 'Leo', v: 0, s: 9 }] }, 1000);
assert.deepStrictEqual(bw.rows.map(r => [r.n, r.s]), [['You', 0], ['Leo', 9]], 'bodyweight friend shown');
// a friend's finished numbers are read only for this party and only if they list you
const pfOf = new Function('A', 'USER', line('const pfOf =') + '\n return pfOf;');
const fr = at => ({ stat: { pf: { p: ['job', 'sam'], v: 4100, n: 15, at } } });
assert.strictEqual(pfOf({ start: 100 }, { id: 'job' })(fr(200)).v, 4100, 'final numbers read');
assert.strictEqual(pfOf({ start: 300 }, { id: 'job' })(fr(200)), null, 'from an earlier party: ignored');
assert.strictEqual(pfOf({ start: 100 }, { id: 'mia' })(fr(200)), null, 'not in that party: ignored');
// the feed folds a party's posts into one card, newest on top
const feed = new Function('postOne', 'USER', 'PO_OPEN', 'esc', 'reportError', src.slice(src.indexOf('const piOf ='), src.indexOf('function postHTML(p) {')) + '; return feedHTML;')(
  p => `[${p.id}]`, { id: 'job' }, new Set(), x => x, () => {});
const at = m => new Date(Date.UTC(2026, 11, 9, 10, m)).toISOString(), st = (id, u, m, pi) => ({ id, user_id: u, n: u, kind: 'stamp', at: at(m), body: pi ? { pi } : {} });
const html = feed([st(3, 'job', 50, ['job', 'sam']), st(2, 'leo', 40), st(1, 'sam', 20, ['sam', 'job'])]);
assert.ok(/^<div class="po-group">\[3\]<details[^>]*><summary[^>]*><span class="po-see">See sam’s post<\/span><span class="po-hide">Hide<\/span><\/summary><div class="stack">\[1\]<\/div><\/details><\/div>\[2\]$/.test(html), 'party posts folded: ' + html);

// initials: first letter, digit or emoji, never a symbol or half an emoji
{ const pi = new Function('esc', line('function pInit') + '\n return pInit;')(s => s);
  assert.deepStrictEqual(['👀 Eyes', '王小明', '"Tank"', '', 'ömer'].map(pi), ['👀', '王', 'T', '?', 'Ö'], 'initials'); }
// someone only invited never takes over as host, and joining a second party asks to leave the first
assert.ok(src.includes('A.partyHost = [USER.id, ...A.party.filter(p => p.in).map(p => p.id)].sort()[0];'), 'only joined people take over');
assert.ok(/joinFriend:[\s\S]{0,900}confirmSheet\(\{ title: `Leave \$\{hn\} party\?`/.test(src), 'join in another party asks first');
// a live party's lifts come before the finished-party numbers in the status
assert.ok(src.includes('if (s.pf && JSON.stringify(s).length > 1300) delete s.pf;'), 'live lifts win the space');
console.log('party card check: ok');
// one odd post (a friend's modified app) must not blank the feed (break test, 9 Dec)
{ const fd = new Function('postOne', 'USER', 'PO_OPEN', 'esc', 'reportError', src.slice(src.indexOf('const piOf ='), src.indexOf('function postHTML(p) {')) + '; return feedHTML;')(p => { if (p.bad) throw new Error('x'); return `[${p.id}]`; }, { id: 'job' }, new Set(), x => x, () => {});
  assert.strictEqual(fd([{ id: 1, kind: 'text', bad: 1, body: {} }, { id: 2, kind: 'text', body: {} }]), '[2]', 'a bad post is skipped, the rest still show'); }
