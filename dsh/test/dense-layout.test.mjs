import test from "node:test"
import assert from "node:assert/strict"
import { denseLayout, placeLabels } from "../dense-layout.mjs"
import { matchingNodes, sortedNodes, networkPage } from "../exploration.mjs"

const links = Array.from({ length: 527 }, (_, i) => ({
  node: { id: "A" + i, display_name: "Name " + i },
  papers: Array.from({ length: Math.ceil(30 / (1 + i / 4)) }, () => ({ publication_year: 2024 })),
}))

test("sorting and paging only change the table, not which nodes are drawn", () => {
  const graph = matchingNodes(links, [1, 2, 3], "")
  const matches = sortedNodes(graph, "name", true)
  assert.notEqual(matches[0], graph[0])
  const page = networkPage(matches, [1, 2, 3], graph[200], 18)
  assert.ok(page.shown.includes(graph[200]))
  assert.equal(page.start, 18)
  assert.equal(page.shown.length, 7)
  assert.deepEqual(graph, links)
  assert.equal(denseLayout(graph, 640, 440).points.length, links.length)
  assert.deepEqual(matchingNodes(graph, [1], "Name 526"), [links.at(-1)])
})

test("every dot fits in the initial viewport, including on short panels", () => {
  for (const [width, height] of [
    [320, 316],
    [410, 260],
    [676, 515],
    [920, 300],
  ]) {
    for (const n of [9, 14, 15, 17, 24, 25, 45, 47, 48, 64, 65, 90, 527]) {
      const { points } = denseLayout(links.slice(0, n), width, height)
      assert.equal(points.length, n)
      for (const [i, p] of points.entries()) {
        assert.ok(p.size > 0)
        assert.ok((Math.min(p.x, 100 - p.x) * width) / 100 >= p.size / 2)
        assert.ok((Math.min(p.y, 100 - p.y) * height) / 100 >= p.size / 2)
        for (let j = 0; j < i; j++) {
          const q = points[j]
          const d = Math.hypot(((p.x - q.x) * width) / 100, ((p.y - q.y) * height) / 100)
          assert.ok(d >= (p.size + q.size) / 2)
        }
      }
    }
  }
})

test("the strongest connections are on the inner ring, outside the center label", () => {
  for (const n of [9, 24, 25, 45, 64]) {
    const { points, rings } = denseLayout(links.slice(0, n), 670, 510)
    assert.equal(rings.length, n <= 24 ? 2 : 3)
    let previous = 0
    for (const p of points) {
      const ring = rings.findIndex(
        ({ rx, ry }) => Math.abs(Math.hypot((p.x - 50) / rx, (p.y - 50) / ry) - 1) < 1e-8,
      )
      assert.ok(ring >= previous)
      previous = ring
      assert.ok(Math.hypot((p.x - 50) * 6.7, (p.y - 50) * 5.1) > 46 + p.size / 2)
    }
    assert.equal(previous, rings.length - 1)
  }
})

for (const count of [45, 527]) {
  test(`automatic labels clear all ${count} dots and one another at multiple zoom levels`, () => {
    const { points } = denseLayout(links.slice(0, count), 700, 520)
    const names = links.map(() => ({ width: 62 }))
    for (const view of [
      { x: 0, y: 0, k: 1 },
      { x: -250, y: -160, k: 2.2 },
      { x: -420, y: -800, k: 5 },
    ]) {
      const labels = placeLabels(points, names, 700, 520, view)
      assert.ok(labels.length > 0)
      const boxes = points.map((p) => {
        const r = (p.size * view.k) / 2
        const x = view.x + p.x * 7 * view.k,
          y = view.y + p.y * 5.2 * view.k
        return { x, y, left: x - r, right: x + r, top: y - r, bottom: y + r }
      })
      for (const { i, dx, dy, width } of labels) {
        const left = boxes[i].x + dx,
          top = boxes[i].y + dy,
          right = left + width,
          bottom = top + 17
        assert.ok(left >= 0 && right <= 700 && top >= 0 && bottom <= 520)
        assert.ok(
          boxes.every(
            (b) => right <= b.left || left >= b.right || bottom <= b.top || top >= b.bottom,
          ),
        )
        boxes.push({ left, top, right, bottom })
      }
    }
  })
}
