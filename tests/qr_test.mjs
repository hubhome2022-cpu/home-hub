// Reads back the codes made by app/js/ui/qr.js with a small decoder written from the QR standard:
// fixed patterns, format and version words, unmasking, codeword order, error-correction check, then the text.
// Run: node tests/qr_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const src = fs.readFileSync(new URL('../app/js/ui/qr.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const qrMatrix = new Function('html', src + '\nreturn qrMatrix;')(null);

// Published tables, typed here independently of the app's own.
const FORMAT_L = [0x77C4, 0x72F3, 0x7DAA, 0x789D, 0x662F, 0x6318, 0x6C41, 0x6976];
const VERSION = { 7: 0x07C94, 8: 0x085BC, 9: 0x09A99, 10: 0x0A4D3 };
const TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const EC = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18];
const NBLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4];
const CENTERS = [0, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MASK = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2,
  (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2];

function gmul(a, b) { let p = 0; for (; b; b >>= 1) { if (b & 1) p ^= a; a <<= 1; if (a & 256) a ^= 0x11D; } return p; }

function decode(m) {
  const n = m.length;
  const v = (n - 17) / 4;
  const at = (r, c) => (m[r][c] ? 1 : 0);
  const fixed = m.map((row) => Array.from(row, () => false));
  const expect = (r, c, want) => { if (r < 0 || c < 0 || r >= n || c >= n) return; fixed[r][c] = true; assert.equal(at(r, c), want ? 1 : 0, 'fixed pattern at ' + r + ',' + c); };
  [[0, 0], [0, n - 7], [n - 7, 0]].forEach(([r0, c0]) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      expect(r0 + r, c0 + c, ring === 3 || ring <= 1);
    }
  });
  CENTERS[v].forEach((r0) => CENTERS[v].forEach((c0) => {
    if ((r0 < 9 && c0 < 9) || (r0 < 9 && c0 > n - 10) || (r0 > n - 10 && c0 < 9)) return;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) expect(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }));
  for (let i = 8; i < n - 8; i++) { expect(6, i, i % 2 === 0); expect(i, 6, i % 2 === 0); }
  expect(n - 8, 8, true);

  const one = [];
  const two = [];
  for (let i = 0; i < 15; i++) { // bit 14 first
    one.push(i < 6 ? [8, i] : i === 6 ? [8, 7] : i === 7 ? [8, 8] : i === 8 ? [7, 8] : [14 - i, 8]);
    two.push(i < 7 ? [n - 1 - i, 8] : [8, n - 15 + i]);
  }
  const word = (cells) => cells.reduce((w, [r, c]) => { fixed[r][c] = true; return (w << 1) | at(r, c); }, 0);
  const f = word(one);
  assert.equal(word(two), f, 'both format copies agree');
  const mask = FORMAT_L.indexOf(f);
  assert.notEqual(mask, -1, 'valid format word');
  if (v >= 7) {
    let a = 0;
    let b = 0;
    for (let i = 17; i >= 0; i--) {
      const x = Math.floor(i / 3);
      const y = n - 11 + (i % 3);
      a = (a << 1) | at(x, y); b = (b << 1) | at(y, x);
      fixed[x][y] = fixed[y][x] = true;
    }
    assert.equal(a, VERSION[v]); assert.equal(b, VERSION[v]);
  }

  const bits = [];
  let up = true;
  for (let c = n - 1; c > 0; c -= 2) {
    if (c === 6) c -= 1;
    for (let i = 0; i < n; i++) {
      const r = up ? n - 1 - i : i;
      [c, c - 1].forEach((k) => { if (!fixed[r][k]) bits.push(at(r, k) ^ (MASK[mask](r, k) === 0 ? 1 : 0)); });
    }
    up = !up;
  }
  const words = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  assert.equal(words.length, TOTAL[v], 'codeword count');

  const nb = NBLOCKS[v];
  const dataTotal = TOTAL[v] - EC[v] * nb;
  const small = Math.floor(dataTotal / nb);
  const long = dataTotal % nb;
  const blocks = Array.from({ length: nb }, () => []);
  let w = 0;
  for (let i = 0; i <= small; i++) blocks.forEach((b, k) => { if (i < small || k >= nb - long) b.push(words[w++]); });
  const data = [].concat(...blocks);
  for (let i = 0; i < EC[v]; i++) blocks.forEach((b) => b.push(words[w++]));
  blocks.forEach((b) => { // a correct block divides evenly: every syndrome is zero
    for (let i = 0, x = 1; i < EC[v]; i++, x = gmul(x, 2)) assert.equal(b.reduce((s, byte) => gmul(s, x) ^ byte, 0), 0, 'error correction');
  });

  const stream = data.map((b) => b.toString(2).padStart(8, '0')).join('');
  assert.equal(stream.slice(0, 4), '0100', 'byte mode');
  const lenBits = v < 10 ? 8 : 16;
  const len = parseInt(stream.slice(4, 4 + lenBits), 2);
  const out = [];
  for (let i = 0; i < len; i++) out.push(parseInt(stream.substr(4 + lenBits + i * 8, 8), 2));
  return Buffer.from(out).toString('utf8');
}

test('codes read back as the same link, at every size', () => {
  const sizes = new Set();
  for (let len = 12; len <= 271; len += 1) {
    const url = ('https://example.com/r/' + 'Quick-Dinner_7/'.repeat(20)).slice(0, len);
    const m = qrMatrix(url);
    assert.ok(m, 'made a code for ' + len);
    sizes.add(m.length);
    assert.equal(decode(m), url);
  }
  assert.equal(sizes.size, 10);
});
test('accents survive and very long links are declined', () => {
  assert.equal(decode(qrMatrix('https://example.com/jalapeño')), 'https://example.com/jalapeño');
  assert.equal(qrMatrix('https://example.com/' + 'x'.repeat(400)), null);
});
