// node faces.mjs export.json faces.png: 世界ランキングに参加した人のアイコン（サーバーの /export の faces）を、1 枚の絵に並べる。
// 横に 32 個ずつ。番号（表の 1 行目の 4 つめの欄にもある）が、並ぶ場所。ない所は透明。
import { readFileSync, writeFileSync } from 'node:fs';
import { decode } from './face.mjs';
import { png } from './png.mjs';

const SIDE = 32, ACROSS = 32;

export async function sheet(faces) {
  const all = Object.entries(faces ?? {}), rows = Math.max(0, ...all.map(([n]) => +n / ACROSS | 0)) + 1, wide = SIDE * ACROSS, out = new Uint8Array(wide * rows * SIDE * 4);
  for (const [n, code] of all) {
    const rgb = decode(Buffer.from(code, 'base64')), left = n % ACROSS * SIDE, top = (n / ACROSS | 0) * SIDE;
    for (let i = 0; i < SIDE * SIDE; i++) out.set([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2], 255], ((top + (i / SIDE | 0)) * wide + left + i % SIDE) * 4);
  }
  return png(wide, rows * SIDE, out);
}

if (process.argv[3]) writeFileSync(process.argv[3], await sheet(JSON.parse(readFileSync(process.argv[2], 'utf8')).faces));
