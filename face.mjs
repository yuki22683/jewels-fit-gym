// アイコン（32×32 の顔写真）の圧縮。大事な順に並んだビット列で、途中までしか届いていなくても、届いた分だけの細かさで絵になる。
// 明るさ 32×32 と色 2 枚 16×16 をウェーブレットで分け、大きい桁から 1 桁ずつ、適応する算術符号で書く。
// ワールド側の書く方は udonc/game/FaceCode.cs（同じ手順。片方を変えたら、もう片方も変える）。ここは読む方と、試すための書く方。
const SCALE = 64, PLANES = 9, CONTEXTS = 61, REFINE = 60;
const LEVELS = [4, 3, 3], SIDE = [32, 16, 16], AT = [0, 1024, 1280], ALL = 1536;
const LIFT = [-1.586134342, -0.05298011854, 0.8829110762, 0.4435068522], GAIN = 1.149604398;

/** 書く順番。粗い帯から、同じ帯の中では 明るさ・色 1・色 2 の順。 */
const ORDER = [], BAND = new Uint8Array(ALL), CH = new Uint8Array(ALL);
for (let band = 0; band <= 4; band++) for (let c = 0; c < 3; c++) {
  if (band > LEVELS[c]) continue;
  const n = SIDE[c], from = band === 0 ? 0 : n >> LEVELS[c] - band + 1, to = band === 0 ? n >> LEVELS[c] : from * 2;
  for (let i = 0; i < to; i++) for (let j = 0; j < to; j++) if (i >= from || j >= from) {
    const k = AT[c] + i * n + j;
    ORDER.push(k); BAND[k] = band; CH[k] = c;
  }
}

function step(v, n, at, gap, odd, c) {
  for (let i = odd; i < n; i += 2) {
    const l = i === 0 ? 1 : i - 1, r = i + 1 === n ? n - 2 : i + 1;
    v[at + i * gap] += c * (v[at + l * gap] + v[at + r * gap]);
  }
}
const line = new Float64Array(32);
function split(v, n, at, gap) {
  for (let s = 0; s < 4; s++) step(v, n, at, gap, 1 - s % 2, LIFT[s]);
  for (let i = 0; i < n; i++) line[i] = v[at + i * gap];
  for (let i = 0; i < n / 2; i++) { v[at + i * gap] = line[i * 2] * GAIN; v[at + (i + n / 2) * gap] = line[i * 2 + 1] / GAIN; }
}
function merge(v, n, at, gap) {
  for (let i = 0; i < n; i++) line[i] = v[at + i * gap];
  for (let i = 0; i < n / 2; i++) { v[at + i * 2 * gap] = line[i] / GAIN; v[at + (i * 2 + 1) * gap] = line[i + n / 2] * GAIN; }
  for (let s = 3; s >= 0; s--) step(v, n, at, gap, 1 - s % 2, -LIFT[s]);
}

// 当たりやすさの見込み（0 と 1 が出た数の、始めの値）。となりに大きい値がいくつあるか、で変える
const NEAR0 = [14, 7, 4, 3, 2], NEAR1 = [1, 2, 2, 3, 3];

class Model {
  constructor() {
    this.n0 = new Int32Array(CONTEXTS); this.n1 = new Int32Array(CONTEXTS);
    for (let x = 0; x < REFINE; x++) { this.n0[x] = NEAR0[x % 5]; this.n1[x] = NEAR1[x % 5]; }
    this.n0[REFINE] = this.n1[REFINE] = 4;
    this.near = new Uint8Array(ALL); this.big = new Uint8Array(ALL);
  }
  /** となり・ひとつ粗い帯の同じ場所・明るさか色か・帯、で分ける。 */
  context(k) {
    const c = CH[k], n = SIDE[c], p = k - AT[c], i = p / n | 0, j = p % n, b = BAND[k];
    const parent = b > 0 && this.big[AT[c] + (i >> 1) * n + (j >> 1)] ? 1 : 0;
    return Math.min(4, this.near[k]) + 5 * (parent + 2 * ((c ? 1 : 0) + 2 * Math.min(2, b)));
  }
  mark(k) {
    this.big[k] = 1;
    const c = CH[k], n = SIDE[c], p = k - AT[c], i = p / n | 0, j = p % n;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (a === 0 && b === 0 || i + a < 0 || i + a >= n || j + b < 0 || j + b >= n) continue;
      this.near[k + a * n + b] += a === 0 || b === 0 ? 2 : 1;
    }
  }
  learn(x, bit) {
    if (bit) this.n1[x] += 2; else this.n0[x] += 2;
    if (this.n0[x] + this.n1[x] > 120) { this.n0[x] = this.n0[x] + 1 >> 1; this.n1[x] = this.n1[x] + 1 >> 1; }
  }
}

/** rgb（0〜255、左上から）→ bytes バイト。 */
export function encode(rgb, bytes) {
  const v = new Float64Array(ALL);
  for (let i = 0; i < 1024; i++) {
    const r = rgb[i * 3] / 255, g = rgb[i * 3 + 1] / 255, b = rgb[i * 3 + 2] / 255, y = 0.299 * r + 0.587 * g + 0.114 * b, q = (i >> 6) * 16 + (i % 32 >> 1);
    v[i] = y - 0.5; v[1024 + q] += (b - y) / 1.772 / 4; v[1280 + q] += (r - y) / 1.402 / 4;
  }
  for (let c = 0; c < 3; c++) for (let l = 0; l < LEVELS[c]; l++) {
    const n = SIDE[c], w = n >> l;
    for (let i = 0; i < w; i++) split(v, w, AT[c] + i * n, 1);
    for (let i = 0; i < w; i++) split(v, w, AT[c] + i, n);
  }
  const out = new Uint8Array(bytes), low = new Int32Array(ALL), m = new Model();
  let at = 0, lo = 0, hi = 65535, wait = 0, full = false;
  const put = b => { if (at < bytes * 8) { if (b) out[at >> 3] |= 128 >> (at & 7); at++; } else full = true; };
  const bit = b => { put(b); for (; wait > 0; wait--) put(1 - b); };
  const code = (n0, n1, b) => {
    const cut = lo + Math.floor((hi - lo + 1) * n0 / (n0 + n1)) - 1;
    if (b) lo = cut + 1; else hi = cut;
    for (;;) {
      if (hi < 32768) bit(0);
      else if (lo >= 32768) { bit(1); lo -= 32768; hi -= 32768; }
      else if (lo >= 16384 && hi < 49152) { wait++; lo -= 16384; hi -= 16384; }
      else return;
      lo = lo * 2; hi = hi * 2 + 1;
    }
  };
  for (let t = 1 << PLANES - 1; t > 0 && !full; t >>= 1) for (const k of ORDER) {
    if (full) break;
    const a = Math.min(Math.floor(Math.abs(v[k]) * SCALE), (1 << PLANES) - 1);
    if (m.big[k]) {
      const b = a >= low[k] + t ? 1 : 0;
      code(m.n0[REFINE], m.n1[REFINE], b); m.learn(REFINE, b);
      if (b) low[k] += t;
      continue;
    }
    const x = m.context(k), b = a >= t ? 1 : 0;
    code(m.n0[x], m.n1[x], b); m.learn(x, b);
    if (!b) continue;
    code(1, 1, v[k] < 0 ? 1 : 0);
    low[k] = t; m.mark(k);
  }
  return out;
}

/** 届いた分のバイト → rgb（0〜255、左上から）。 */
export function decode(data) {
  const bits = data.length * 8, low = new Int32Array(ALL), v = new Float64Array(ALL), sign = new Int8Array(ALL), m = new Model();
  let at = 0, lo = 0, hi = 65535, val = 0;
  const get = () => { const b = at < bits ? data[at >> 3] >> 7 - (at & 7) & 1 : 0; at++; return b; };
  for (let i = 0; i < 16; i++) val = val * 2 + get();
  const code = (n0, n1) => {
    const cut = lo + Math.floor((hi - lo + 1) * n0 / (n0 + n1)) - 1, b = val > cut ? 1 : 0;
    if (b) lo = cut + 1; else hi = cut;
    for (;;) {
      if (lo >= 32768) { lo -= 32768; hi -= 32768; val -= 32768; }
      else if (lo >= 16384 && hi < 49152) { lo -= 16384; hi -= 16384; val -= 16384; }
      else if (hi >= 32768) return b;
      lo = lo * 2; hi = hi * 2 + 1; val = val * 2 + get();
    }
  };
  const END = bits + 4;   // これより先を読んだら、まだ届いていない所
  read: for (let t = 1 << PLANES - 1; t > 0; t >>= 1) for (const k of ORDER) {
    if (m.big[k]) {
      const b = code(m.n0[REFINE], m.n1[REFINE]);
      if (at > END) break read;
      m.learn(REFINE, b);
      if (b) low[k] += t;
      v[k] = low[k] + t / 2;
      continue;
    }
    const x = m.context(k), b = code(m.n0[x], m.n1[x]);
    if (at > END) break read;
    m.learn(x, b);
    if (!b) continue;
    sign[k] = code(1, 1) ? -1 : 1;
    if (at > END) break read;
    low[k] = t; v[k] = t * 1.45; m.mark(k);
  }
  for (let k = 0; k < ALL; k++) v[k] *= sign[k] / SCALE;
  for (let c = 0; c < 3; c++) for (let l = LEVELS[c] - 1; l >= 0; l--) {
    const n = SIDE[c], w = n >> l;
    for (let i = 0; i < w; i++) merge(v, w, AT[c] + i, n);
    for (let i = 0; i < w; i++) merge(v, w, AT[c] + i * n, 1);
  }
  const near = (c, x, y) => v[AT[c] + Math.min(15, Math.max(0, y)) * 16 + Math.min(15, Math.max(0, x))];
  const soft = (c, i, j) => {   // 色は、まわりとならして 2 倍に
    const x = (j - 0.5) / 2, y = (i - 0.5) / 2, a = Math.floor(x), b = Math.floor(y), fx = x - a, fy = y - b;
    return (near(c, a, b) * (1 - fx) + near(c, a + 1, b) * fx) * (1 - fy) + (near(c, a, b + 1) * (1 - fx) + near(c, a + 1, b + 1) * fx) * fy;
  };
  const out = new Uint8Array(3072);
  for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) {
    const y = v[i * 32 + j] + 0.5, r = y + 1.402 * soft(2, i, j), b = y + 1.772 * soft(1, i, j), g = (y - 0.299 * r - 0.114 * b) / 0.587, o = (i * 32 + j) * 3;
    [r, g, b].forEach((q, n) => { out[o + n] = Math.max(0, Math.min(255, Math.round(q * 255))); });
  }
  return out;
}
