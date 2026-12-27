// A small QR code maker (byte mode, low error correction, versions 1-10),
// so the fridge can hand a link to a phone without any outside service.
import { html } from '../vendor.js';

// Per version at level L: [error-correction bytes per block, [data bytes in each block]]
const BLOCKS = [null, [7, [19]], [10, [34]], [15, [55]], [20, [80]], [26, [108]], [18, [68, 68]], [20, [78, 78]], [24, [97, 97]], [30, [116, 116]], [18, [68, 68, 69, 69]]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function errorBytes(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = gen.concat([0]);
    gen.forEach((g, j) => { next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rem = data.concat(new Array(n).fill(0));
  data.forEach((_, i) => {
    const f = rem[i];
    if (f) gen.forEach((g, j) => { rem[i + j] ^= mul(g, f); });
  });
  return rem.slice(data.length);
}

/** Returns rows of booleans (true = dark), or null when the text is too long. */
export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let v = 1;
  const room = (n) => BLOCKS[n][1].reduce((a, b) => a + b, 0);
  while (v <= 10 && room(v) < bytes.length + (v < 10 ? 2 : 3)) v++;
  if (v > 10) return null;

  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(4, 4); push(bytes.length, v < 10 ? 8 : 16);
  bytes.forEach((b) => push(b, 8));
  const cap = room(v) * 8;
  push(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < room(v); i++) data.push(i % 2 ? 17 : 236);

  const ecLen = BLOCKS[v][0];
  const blocks = [];
  let at = 0;
  BLOCKS[v][1].forEach((n) => { const d = data.slice(at, at + n); at += n; blocks.push({ d: d, e: errorBytes(d, ecLen) }); });
  const out = [];
  const longest = Math.max.apply(null, BLOCKS[v][1]);
  for (let i = 0; i < longest; i++) blocks.forEach((b) => { if (i < b.d.length) out.push(b.d[i]); });
  for (let i = 0; i < ecLen; i++) blocks.forEach((b) => out.push(b.e[i]));

  const size = 17 + 4 * v;
  const m = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r, c, on) => { if (r >= 0 && c >= 0 && r < size && c < size) { m[r][c] = !!on; fixed[r][c] = true; } };
  [[3, 3], [3, size - 4], [size - 4, 3]].forEach((p) => {
    for (let dr = -4; dr <= 4; dr++) for (let dc = -4; dc <= 4; dc++) {
      const ring = Math.max(Math.abs(dr), Math.abs(dc));
      set(p[0] + dr, p[1] + dc, ring !== 2 && ring !== 4);
    }
  });
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  ALIGN[v].forEach((r) => ALIGN[v].forEach((c) => {
    if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) return;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }));
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
    const info = (v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const on = (info >> i) & 1;
      set(Math.floor(i / 3), size - 11 + (i % 3), on);
      set(size - 11 + (i % 3), Math.floor(i / 3), on);
    }
  }
  const format = (grid, mask) => {
    const d = (1 << 3) | mask; // level L
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const f = ((d << 10) | rem) ^ 0x5412;
    const bit = (i) => ((f >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) grid[i][8] = bit(i);
    grid[7][8] = bit(6); grid[8][8] = bit(7); grid[8][7] = bit(8);
    for (let i = 9; i < 15; i++) grid[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) grid[size - 15 + i][8] = bit(i);
    grid[size - 8][8] = true;
  };
  for (let i = 0; i < 9; i++) { fixed[8][i] = true; fixed[i][8] = true; }
  for (let i = 0; i < 8; i++) { fixed[8][size - 1 - i] = true; fixed[size - 1 - i][8] = true; }

  let k = 0;
  let up = true;
  for (let c = size - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (let n = 0; n < size; n++) {
      const r = up ? size - 1 - n : n;
      [c, c - 1].forEach((cc) => {
        if (fixed[r][cc]) return;
        m[r][cc] = k < out.length * 8 && ((out[k >> 3] >> (7 - (k & 7))) & 1) === 1;
        k++;
      });
    }
    up = !up;
  }

  const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2,
    (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2];
  let best = null;
  MASKS.forEach((fn, i) => {
    const g = m.map((row, r) => row.map((on, c) => (fixed[r][c] ? on : on !== (fn(r, c) === 0))));
    format(g, i);
    const p = penalty(g, size);
    if (!best || p < best.p) best = { p: p, g: g };
  });
  return best.g;
}

function penalty(g, size) {
  let p = 0;
  let dark = 0;
  const line = (get) => {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && get(i) === get(i - 1)) run++;
      else { if (run >= 5) p += run - 2; run = 1; }
    }
  };
  for (let i = 0; i < size; i++) { line((c) => g[i][c]); line((r) => g[r][i]); }
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    if (g[r][c]) dark++;
    if (r && c && g[r][c] === g[r - 1][c] && g[r][c] === g[r][c - 1] && g[r][c] === g[r - 1][c - 1]) p += 3;
  }
  return p + Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
}

export function QrCode(props) {
  const g = qrMatrix(props.text);
  if (!g) return null;
  const n = g.length + 8;
  let d = '';
  g.forEach((row, r) => row.forEach((on, c) => { if (on) d += 'M' + (c + 4) + ' ' + (r + 4) + 'h1v1h-1z'; }));
  return html`<svg viewBox=${'0 0 ' + n + ' ' + n} role="img" aria-label=${props.label || 'QR code'} shape-rendering="crispEdges"
    style=${'width:' + props.size + ';height:' + props.size + ';flex-shrink:0;border-radius:1.2rem;background:#fff'}><path d=${d} fill="#1F2321"></path></svg>`;
}
