// Self-check for the Strava (.fit) export. Run: node tests/fit_check.js
// Walks the file like a FIT reader would: header, both CRCs, every definition and data message, sizes add up.
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
const pick = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const { fitFile, fitCrc } = new Function('parseYmd', 'validSet', pick('// fit:start', '// fit:end') + '; return { fitFile, fitCrc };')(
  s => new Date(s + 'T00:00:00Z'), s => s.w != null && s.r > 0);
const start = Date.UTC(2026, 11, 5, 10, 0), w = { date: '2026-12-05', start, end: start + 50 * 60e3, ex: [
  { name: 'Leg Press', sets: [{ w: 140, r: 10 }, { w: 150, r: 8 }, { w: null, r: null }] }, { name: 'Leg Curl', sets: [{ w: 45.5, r: 12 }] }] };
const b = fitFile(w, -480);
const dv = new DataView(b.buffer);
assert.strictEqual(b[0], 14); assert.strictEqual(String.fromCharCode(...b.slice(8, 12)), '.FIT');
assert.strictEqual(dv.getUint32(4, true), b.length - 16, 'data size in header');
assert.strictEqual(dv.getUint16(12, true), fitCrc(b, 0, 12), 'header CRC');
assert.strictEqual(dv.getUint16(b.length - 2, true), fitCrc(b, 0, b.length - 2), 'file CRC');
const defs = {}, count = {}, vals = {};
let p = 14;
while (p < b.length - 2) {
  const h = b[p++], local = h & 15;
  if (h & 0x40) { const g = dv.getUint16(p + 2, true), n = b[p + 4], f = []; for (let i = 0; i < n; i++) f.push([b[p + 5 + i * 3], b[p + 6 + i * 3]]); defs[local] = { g, f }; p += 5 + n * 3; }
  else { const d = defs[local]; assert(d, 'data before definition'); const v = {}; for (const [num, size] of d.f) { v[num] = size === 1 ? b[p] : size === 2 ? dv.getUint16(p, true) : dv.getUint32(p, true); p += size; } count[d.g] = (count[d.g] || 0) + 1; (vals[d.g] = vals[d.g] || []).push(v); }
}
assert.strictEqual(p, b.length - 2, 'messages fill the file exactly');
assert.strictEqual(count[225], 3, 'one set message per valid set');
assert.deepStrictEqual([count[0], count[18], count[19], count[34], count[21]], [1, 1, 1, 1, 2]);
assert.strictEqual(vals[18][0][5], 10, 'sport training'); assert.strictEqual(vals[18][0][6], 20, 'strength training');
assert.strictEqual(vals[18][0][7], 50 * 60e3, 'session time in ms');
assert.strictEqual(vals[225][2][4], Math.round(45.5 * 16), 'weight in 1/16 kg'); assert.strictEqual(vals[225][0][3], 10);
assert.strictEqual(vals[0][0][4], Math.round(start / 1000) - 631065600, 'FIT epoch');
console.log('FIT export: all checks passed');
