import test from "node:test"
import assert from "node:assert/strict"
import { analyzeDirections, direction, groupByDirection } from "../../skills/traca/scripts/alex.ts"
import { call } from "../../skills/traca/scripts/tools.mjs"
import { directionLabel, timeline } from "../analysis.mjs"
import { zh, en } from "../strings.mjs"

const paper = (id, display_name, publication_year = 2022) => ({
  id: "https://openalex.org/W" + id,
  display_name,
  publication_year,
  authorships: [],
})
const topic = (display_name) => ({ display_name, id: "https://openalex.org/T1" })

test("source topics outrank every title and only the remaining records contribute to clustering", () => {
  const a = {
    ...paper(1, "Single-cell transcriptomics in reefs"),
    primary_topic: topic(" Marine ecology "),
    topics: [topic("Other")],
  }
  const b = {
    ...paper(2, "Neural networks for reef monitoring"),
    primary_topic: topic(" "),
    topics: [null, topic("Marine ecology")],
  }
  const c = paper(3, "Single-cell transcriptomics in pollen")
  const result = analyzeDirections([a, b, c])
  assert.equal(direction(a), "Marine ecology")
  assert.equal(direction(b), "Marine ecology")
  assert.equal(result.count, 1)
  assert.deepEqual(result.groups[0], { name: "Marine ecology", origin: "source", works: [a, b] })
  assert.equal(result.byPaper.get(c).origin, "unclassified")
  assert.equal(
    directionLabel(result.byPaper.get(a), (k) => zh[k]),
    "来源主题 · Marine ecology",
  )
})

test("unseen phrases give independent clusters across languages, spelling, and input order", () => {
  const works = [
    paper(1, "Mapping amber-glass inclusions"),
    paper(2, "Identification of amber glass fragments"),
    paper(3, "基于古城遗址的年代测定"),
    paper(4, "古城遗址与文化传播"),
    paper(5, "Methods for violet tides"),
    paper(6, "Violet tide forecasting"),
    paper(7, "A survey of isolated volcanoes"),
  ]
  const initial = analyzeDirections(works)
  assert.equal(initial.count, 3)
  const reversed = analyzeDirections([...works].reverse())
  for (const work of works) assert.equal(direction(work, initial), direction(work, reversed))
  const labels = works.map((w) => direction(w, initial))
  assert.match(labels[0], /^amber[- ]glass$/i)
  assert.equal(labels[2], "古城遗址")
  assert.match(labels[4], /^violet tides?$/i)
  for (const i of [0, 2, 4]) assert.equal(labels[i], labels[i + 1])
  assert.equal(labels[6], "未分类")
  assert.equal(initial.byPaper.size, works.length)
  assert.deepEqual(
    initial.groups.flatMap((g) => g.works.map((w) => w.id)).sort(),
    works.map((w) => w.id),
  )
})

test("duplicate versions, venue, empty titles and boilerplate cannot establish a research direction", () => {
  const titles = [
    "A new method for astronomy",
    "A NEW METHOD FOR ASTRONOMY",
    "A new method for archaeology",
    " ",
    null,
  ]
  const works = titles.map((title, i) =>
    Object.freeze({ ...paper(i, title), venue: "Journal of Linguistics" }),
  )
  const sample = analyzeDirections(works, en.unclassified)
  assert.equal(sample.count, 0)
  assert.equal(sample.groups.length, 1)
  assert.equal(direction(works[0], sample), "Unclassified")
  assert.equal(
    directionLabel(sample.groups[0], (k) => en[k]),
    "Unclassified",
  )
  assert.deepEqual(groupByDirection([]), [])
  assert.equal(direction(paper(7, "Deep learning for image segmentation")), "未分类")
})

test("year bins and filtered papers preserve full-sample assignments without leaking across samples", () => {
  const a = paper(1, "Valley echoes across mountains", 2021)
  const b = paper(2, "The physics of valley echoes", 2025)
  const c = paper(3, "Running across mountains", null)
  const first = analyzeDirections([a, b])
  const second = analyzeDirections([a, c])
  assert.notEqual(direction(a, first), direction(a, second))
  for (const span of [1, 2, 5]) {
    const { rows } = timeline([a, b], span, first.groups)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].origin, "title")
    assert.equal(rows[0].name, direction(a, first))
    assert.equal(rows[0].cells.get(0)[0], a)
    assert.match(
      directionLabel(rows[0], (k) => zh[k]),
      /^按标题归类 · Valley echoes/i,
    )
  }
  assert.equal(direction(a), "未分类")
})

test("overlapping clusters retain every work once, even with a source label collision", () => {
  const works = [
    { ...paper(1, "X"), primary_topic: topic("Polar clouds") },
    paper(2, "Aurora flux above polar clouds"),
    paper(3, "Aurora flux and seasonal variation"),
    paper(4, "Polar clouds and tides"),
    paper(5, "Polar clouds and rainfall"),
    paper(6, "Orchestral rhythm"),
  ]
  const { groups, byPaper } = analyzeDirections(works)
  assert.equal(byPaper.get(works[0]).origin, "source")
  assert.equal(byPaper.get(works[1]).origin, "title")
  assert.equal(byPaper.get(works[1]), byPaper.get(works[3]))
  assert.notEqual(byPaper.get(works[0]).name, byPaper.get(works[1]).name)
  assert.equal(groups.flatMap((g) => g.works).length, works.length)
  assert.equal(byPaper.size, works.length)
  assert.equal(new Set(groups.map((g) => g.name)).size, groups.length)
  assert.equal(groups.at(-1).origin, "unclassified")
})

test("agent results cluster the full sample before truncating citations", async (t) => {
  const results = [paper(1, "Glacier lakes and sediments"), paper(2, "Glacier lake forecasts", 2024)]
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.ok(new URL(url).searchParams.get("select").split(",").includes("topics"))
    return Response.json({ meta: { count: 2 }, results })
  })
  const summary = await call("traca_trail", { id: "A1", limit: 1 })
  const recent = await call("traca_recent", { id: "A1", limit: 1 })
  assert.equal(summary.works.length, 1)
  assert.equal(summary.tracks[0].count, 2)
  assert.equal(summary.tracks[0].origin, "title")
  assert.equal(summary.works[0].direction, summary.tracks[0].name)
  assert.equal(recent.works[0].direction, summary.tracks[0].name)
})
