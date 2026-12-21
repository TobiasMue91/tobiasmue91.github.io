// npm run test:sunset_hoops – exercise the page's actual rules without a browser.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const html = readFileSync(
  new URL("../games/sunset_hoops.html", import.meta.url),
  "utf8",
);
const { rack, aim, position } = Function(
  html.split('<script id="rules">')[1].split("</script>")[0] + ";return Hoops",
)();
const a = rack(91),
  b = rack(91);
for (let i = 0; i < 1000; i++) {
  const x = a() * 260;
  assert.equal(x, b() * 260);
  assert.ok(Math.abs(x) <= 260);
  const shot = aim(x, -x / 1.35, 174);
  assert.equal(shot.points, 3);
  assert.deepEqual(position(shot, 0), [x, 641, 59]);
  assert.ok(Math.abs(position(shot, 1)[0]) < 1e-8);
  assert.equal(position(shot, 1)[1], 313);
  assert.ok(position(shot, 1.2)[1] > 390);
}
for (const side of [-1, 1]) {
  for (const [distance, points, rim] of [
    [15, 3, false],
    [16, 2, true],
    [29, 2, true],
    [30, 0, true],
    [68, 0, true],
    [69, 0, false],
  ]) {
    const shot = aim(side * distance, 0, 174);
    assert.equal(shot.points, points);
    assert.equal(shot.rim, rim);
    if (rim && !points) assert.ok(position(shot, 1.1)[1] < 313);
  }
}
assert.equal(aim(0, 0, 75).label, "Short");
assert.equal(aim(0, 0, 320).label, "Long");
