// RGBA（左上から、1 画素 4 バイト）→ PNG。サーバー（返事の小さい絵）と、アイコンの一覧の両方で使う。
const TABLE = new Uint32Array(256).map((_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });

function chunk(name, data) {
  const out = new Uint8Array(data.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < data.length + 8; i++) c = TABLE[(c ^ out[i]) & 255] ^ c >>> 8;
  view.setUint32(data.length + 8, ~c >>> 0);
  return out;
}

export async function png(width, height, rgba) {
  const lines = new Uint8Array((width * 4 + 1) * height), head = new Uint8Array(13), view = new DataView(head.buffer);
  for (let y = 0; y < height; y++) lines.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, 6], 8);
  const packed = new Uint8Array(await new Response(new Blob([lines]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  return new Uint8Array(await new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', packed), chunk('IEND', new Uint8Array(0))]).arrayBuffer());
}
