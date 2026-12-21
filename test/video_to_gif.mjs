// npm run test:video_to_gif. No dependencies. GIF89a timing, trim, legacy sizes and LZW round-trip.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const html = readFileSync(
  new URL("../tools/video_to_gif_converter.html", import.meta.url),
  "utf8",
);
const { number, seconds, clock, plan, frame } = runInNewContext(
  html.slice(html.indexOf("function engine()"), html.indexOf("// End core")) +
    ";engine()",
);
for (const x of [
  "",
  "  ",
  "👋",
  "-1",
  "1:61",
  "1:20:20",
  "0x11",
  "12 ms",
  "1e9",
])
  assert.ok(Number.isNaN(seconds(x)));
assert.equal(seconds(" 00:01,25 "), 1.25);
assert.equal(seconds("0"), 0);
assert.equal(seconds(" 2,50 s "), 2.5);
assert.equal(number(" 800 PX ", "px"), 800);
assert.equal(clock(59.999), "01:00.00");
assert.equal(clock(36000), "600:00.00");
for (const [duration, fps, mode, width, ratio, q, h, n, size] of [
  [1, 10, 0, 320, 9 / 16, 1, 180, 10, 394],
  [1, 10, 1, 320, 9 / 16, 1, 180, 10, 394],
  [1, 10, 2, 320, 9 / 16, 1, 180, 18, 709],
  [0.04, 5, 2, 50, 9 / 16, 1, 28, 1, 1],
  [0.2, 10, 2, 320, 9 / 16, 1, 180, 2, 79],
  [0.21, 10, 2, 320, 9 / 16, 1, 180, 4, 158],
  [3, 30, 0, 800, 9 / 16, 2, 450, 90, 43.3],
  [3, 5, 1, 320, 16 / 9, 0, 569, 15, 800],
  [0.1, 10, 0, 50, 3 / 4, 1, 38, 1, 1],
  [1.1, 15, 0, 320, 1, 1, 320, 17, 1.2],
]) {
  const s = plan(0, duration, width, ratio, fps, mode, q);
  assert.equal(s.height, h);
  assert.equal(s.count, n);
  assert.equal(
    s.bytes > 1048576
      ? +(s.bytes / 1048576).toFixed(1)
      : Math.round(s.bytes / 1024),
    size,
  );
}
for (const fps of [5, 10, 15, 24, 29, 30]) {
  const s = plan(1, 4, 800, 1, fps, 0, 2);
  assert.equal(
    Array.from({ length: s.count }, (_, i) => s.delay(i)).reduce(
      (a, b) => a + b,
    ),
    300,
  );
}
for (const [mode, order] of [
  [0, [0, 1, 2, 3]],
  [1, [3, 2, 1, 0]],
  [2, [0, 1, 2, 3, 2, 1]],
]) {
  const s = plan(0.3, 0.7, 50, 1, 10, mode, 1);
  assert.deepEqual(
    Array.from({ length: s.count }, (_, i) =>
      Math.round((s.time(i) - 0.3) * 10),
    ),
    order,
  );
}
assert.equal(plan(0, 100000, 800, 1, 30, 0, 1).count, 3000000);
// Independent decoder, GIF89a Appendix F. Exercise each code width and dictionary clears.
let seed = 1;
const src = Uint8Array.from(
  { length: 65536 },
  () => (seed = (seed * 16807) % 2147483647) % 64,
);
for (const q of [0, 1, 2]) {
  const rgba = Uint8ClampedArray.from(
    Array.from(src, (k) => [
      (k >> 4) * 64,
      ((k >> 2) & 3) * 64,
      (k & 3) * 64,
      255,
    ]).flat(),
  );
  const gif = frame(rgba, 256, 256, q, 10, true, true);
  assert.equal(Buffer.from(gif.slice(0, 6)).toString(), "GIF89a");
  assert.equal(gif.at(-1), 59);
  const palette = gif.slice(50, 818),
    bytes = [];
  assert.equal(gif[818], 8);
  for (let p = 819; gif[p]; p += gif[p] + 1)
    bytes.push(...gif.slice(p + 1, p + 1 + gif[p]));
  let dict,
    bits,
    prev,
    bit = 0,
    pos = 0,
    clears = 0;
  while (bit < bytes.length * 8) {
    let code = 0;
    for (let j = 0; j < (bits || 9); j++, bit++)
      code |= ((bytes[bit >> 3] >> bit % 8) & 1) << j;
    if (code === 256) {
      bits = 9;
      dict = Array.from({ length: 258 }, (_, i) => [i]);
      prev = null;
      clears++;
      continue;
    }
    if (code === 257) break;
    const token = dict[code] ?? [...prev, prev[0]];
    if (prev) {
      dict.push([...prev, token[0]]);
      if (dict.length === 1 << bits && bits < 12) bits++;
    }
    for (const idx of token) {
      const k = src[pos++];
      assert.deepEqual(Array.from(palette.slice(idx * 3, idx * 3 + 3)), [
        (k >> 4) * 64,
        ((k >> 2) & 3) * 64,
        (k & 3) * 64,
      ]);
    }
    prev = token;
  }
  assert.equal(pos, src.length);
  assert.ok(clears > 1);
}
console.log("GIF plans, timing and RGB round-trips passed");
