// npm run test:strata — Node only. Seeded geology, discovery boundaries,
// reproducible undo, particle motion and multi-stage material reactions.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
const html = readFileSync(new URL('../games/strata.html', import.meta.url), 'utf8')
const create = vm.runInNewContext(
  '(' + html.slice(html.indexOf('function createWorld'), html.indexOf('const icons')).trim() + ')',
)
const make = () => create(100, 190, 349, (m) => found.add(m))
const found = new Set()
const world = make()
const step = (w, n) => {
  while (n--) w.step()
}
assert.deepEqual(world.cell, make().cell)
step(world, 120)
assert.equal(found.size, 0)
const [x, y] = world.veins[0]
world.paint(x, y, 3, 0)
assert(found.has(18))
const before = world.snapshot()
function pour() {
  world.paint(45, 10, 3, 1)
  step(world, 120)
  assert.equal(world.cell.filter((v) => v === 1).length, 29)
  return world.cell.slice()
}
const after = pour()
world.restore(before)
assert.deepEqual(pour(), after)
function empty() {
  const w = make()
  w.cell.fill(0)
  w.buried.fill(0)
  found.clear()
  return w
}
for (const [a, b, product] of [
  [2, 5, 7],
  [2, 13, 14],
  [2, 21, 22],
  [2, 6, 27],
  [2, 9, 30],
  [13, 30, 31],
  [13, 18, 19],
  [13, 1, 15],
  [4, 8, 10],
  [4, 10, 9],
  [10, 21, 32],
  [13, 24, 34],
  [4, 28, 29],
  [4, 27, 28],
  [4, 16, 2],
  [4, 26, 4],
]) {
  const w = empty()
  w.cell[18940] = a
  w.cell[18941] = b
  w.step()
  assert(w.cell.includes(product), a + ' + ' + b + ' should make ' + product)
}
const forest = empty()
forest.cell[18940] = 7
step(forest, 360)
assert(found.has(8))
const pressure = empty()
pressure.cell[18940] = 7
for (let k = 1; k <= 10; k++) pressure.cell[18940 - 100 * k] = 3
pressure.cell[18939] = pressure.cell[18941] = 3
step(pressure, 245)
assert(found.has(23) && found.has(24))
pressure.cell[18941] = 13
pressure.step()
assert(found.has(25))
const sky = empty()
sky.cell[1543] = 12
step(sky, 25)
assert(found.has(16))
console.log('Strata checks passed')
