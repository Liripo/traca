import test from "node:test"
import assert from "node:assert/strict"
import { timeline } from "../analysis.mjs"
import { analyzeDirections, relations } from "../../skills/traca/scripts/alex.ts"
import {
  annualActivity,
  exploreSample,
  featuredPaper,
  filterNetwork,
  networkLayout,
  matchingNodes,
  paperCountRange,
  sortedNodes,
  networkPage,
  pageSize,
  sharedPapers,
  nodeDiameter,
  researchPeriods,
  yearsOf,
  yearRange,
} from "../exploration.mjs"

const center = { id: "A1", display_name: "Author A" }
const colleague = { id: "A2", display_name: "Primary Contributor", orcid: "0000-0000-0000-0001" }
const other = { id: "A3", display_name: "Author C" }
const school = { id: "I1", display_name: "River College", type: "education" }
const company = { id: "I2", display_name: "Harbor Co", type: "company" }
function paper(id, publication_year, cited_by_count, topic, author, org = school) {
  return {
    id,
    display_name: id,
    publication_year,
    cited_by_count,
    primary_topic: topic ? { display_name: topic } : undefined,
    authorships: [
      { author: center, institutions: [school] },
      { author, institutions: [org] },
    ],
  }
}
const papers = [
  paper("W1", 2016, 10, "Design", colleague),
  paper("W2", 2019, 20, "Design", other),
  paper("W3", 2019, 4, "Geography", colleague, company),
  paper("W4", 2022, 2, "Design", colleague),
  paper("W5", 2025, 2, null, other, company),
  paper("W6", null, 99, null, other),
]
const directions = analyzeDirections(papers)
const edges = relations(papers, center, 0)

test("the graph includes exactly three papers and the table can search below its minimum", () => {
  const types = [1, 2, 3]
  const { graph, counts, available } = filterNetwork(edges, types)
  assert.deepEqual(
    graph.map((edge) => edge.papers.length),
    [6, 3, 3],
  )
  assert.deepEqual(counts, [0, 2, 1, 0])
  assert.ok(available.has(3))
  assert.deepEqual(
    filterNetwork(edges, types, 4).graph.map((e) => e.node),
    [school],
  )
  assert.deepEqual(filterNetwork(edges, types, 1).graph, edges)
  assert.deepEqual(filterNetwork(edges, [3]).graph, [])
  assert.deepEqual(
    matchingNodes(edges, [3], "harbor").map((e) => e.node),
    [company],
  )
})

test("one-paper rows can be selected without revealing other low-count nodes", () => {
  const single = { node: { id: "A99", display_name: "Another Contributor" }, papers: [papers[2]] }
  const business = { node: company, papers: [papers[0]] }
  const sample = [...edges.filter((e) => e.node !== company), single, business]
  const types = [1, 2, 3]
  assert.deepEqual(matchingNodes(sample, types, "", 1), [single, business])
  assert.deepEqual(matchingNodes(sample, types, "contributor", 1), [single])
  assert.deepEqual(matchingNodes(sample, [3], "contributor", 1), [])
  const initial = filterNetwork(sample, types)
  const pinned = filterNetwork(sample, types, 3, single)
  assert.deepEqual(pinned.graph, [...initial.graph, single])
  assert.deepEqual(pinned.counts, [0, 3, 1, 0])
  assert.deepEqual(filterNetwork(sample, [3], 3, single).graph, [])
  assert.deepEqual(filterNetwork(sample, types), initial)
})

test("paper count filters support exact, inclusive and one-sided ranges alongside name and type", () => {
  const counts = (value, query = "", types = [1, 2, 3]) =>
    matchingNodes(edges, types, query, value).map((edge) => edge.papers.length)
  assert.deepEqual(counts(2), [2])
  assert.deepEqual(counts(3), [3, 3])
  assert.deepEqual(counts(4), [])
  assert.deepEqual(counts({ min: "2", max: "3" }), [3, 3, 2])
  assert.deepEqual(counts({ min: "3", max: "3" }, "contributor", [1]), [3])
  assert.deepEqual(counts({ min: "", max: "3" }, "", [3]), [2])
  assert.deepEqual(counts({ min: "3", max: "" }), [6, 3, 3])
  assert.deepEqual(counts({ min: "", max: "" }), counts(null))
  assert.deepEqual(counts(null), [6, 3, 3, 2])
  assert.equal(filterNetwork(edges, [1, 2, 3]).graph.length, 3)
})

test("invalid count ranges do not silently broaden the search", () => {
  for (const filter of [
    { min: "3", max: "2" },
    { min: "", max: "0" },
    { min: "-1", max: "" },
    { min: "2.5", max: "" },
    { min: "1e2", max: "" },
    { min: "", max: "abc" },
  ]) {
    assert.equal(paperCountRange(filter), null)
    assert.deepEqual(matchingNodes(edges, [1, 2, 3], "", filter), [])
  }
})

test("node diameters are bounded, deterministic and distinguish small counts", () => {
  for (const peak of [1, 2, 3, 10, 100]) {
    let previous = 0
    for (let count = 1; count <= peak; count++) {
      const d = nodeDiameter(count, peak)
      assert.ok(d > previous && d >= 19 && d <= 44)
      assert.equal(d, nodeDiameter(count, peak))
      previous = d
    }
  }
  assert.ok(nodeDiameter(2, 100) - nodeDiameter(1, 100) > 3)
})

test("timeline, coauthor and papers intersect without changing the original sample", () => {
  const results = exploreSample(
    papers,
    directions,
    edges,
    { name: "Design", year: 2016, span: 4 },
    colleague.id,
  )
  assert.deepEqual(results.evidence, [papers[0]])
  assert.deepEqual(results.trackPapers, papers.slice(0, 2))
  assert.deepEqual(
    results.links.map((e) => [e.node.id, e.papers.length]),
    [
      ["I1", 2],
      ["A2", 1],
      ["A3", 1],
    ],
  )
  assert.deepEqual(results.related, [papers[0], papers[2], papers[3]])
  assert.equal(results.groups.find((g) => g.name === "Design").works.length, 2)
  assert.equal(directions.groups.find((g) => g.name === "Design").works.length, 3)
  assert.equal(edges[0].papers.length, 6)
  assert.equal(exploreSample(papers, directions, edges, null, null).evidence, papers)
  assert.deepEqual(
    exploreSample(papers, directions, edges, { year: 2019, span: 1 }, null).evidence,
    papers.slice(1, 3),
  )
})

test("publication bars retain the time axis and count only the selected node's dated papers", () => {
  for (const span of [1, 2, 5]) {
    const all = timeline(papers, span, directions.groups)
    const { groups } = exploreSample(papers, directions, edges, null, other.id)
    const { columns, rows } = timeline(papers, span, groups)
    assert.deepEqual(
      columns.map((c) => c.label),
      all.columns.map((c) => c.label),
    )
    assert.deepEqual(
      columns.flatMap((c) => c.papers),
      [papers[1], papers[4]],
    )
    for (const [i, col] of columns.entries()) {
      const total = rows.reduce((sum, row) => sum + (row.cells.get(i)?.length || 0), 0)
      assert.equal(col.papers.length, total)
      // Empty periods keep their place on the axis but cannot be selected.
      if (!total) continue
      assert.deepEqual(
        exploreSample(papers, directions, edges, { year: col.year, span }, other.id).evidence,
        col.papers,
      )
    }
  }
})

function networkNodes(links, types, query, selected, sort = "count", desc = true, offset = 0) {
  const graph = matchingNodes(links, types, query)
  return networkPage(sortedNodes(graph, sort, desc), types, selected, offset)
}

test("node search keeps rare categories and a selected node outside the first page", () => {
  const more = Array.from({ length: 14 }, (_, i) => ({
    node: { id: "A" + (i + 10), display_name: "Person " + i },
    papers,
  }))
  const list = more.concat(edges)
  const { shown } = networkNodes(list, [1, 2, 3], "", more[13])
  assert.equal(shown.length, pageSize + 3)
  assert.ok(shown.includes(more[13]))
  assert.ok(shown.some((e) => e.node === school))
  assert.ok(shown.some((e) => e.node === company))
  assert.deepEqual(
    networkNodes(list, [2], "river").matches.map((e) => e.node),
    [school],
  )
  assert.deepEqual(networkNodes(list, [1], "river").matches, [])
  for (const query of ["CONTRIBUTOR", "0000-0000-0000-0001", "primary contributor"]) {
    assert.deepEqual(
      networkNodes(list, [1], query).matches.map((e) => e.node),
      [colleague],
    )
  }
})

test("company-only and hidden legends exclude pinned people from both chart and table", () => {
  const person = edges.find(({ node }) => node === colleague)
  const business = edges.find(({ node }) => node === company)
  const only = networkNodes(edges, [3], "", person)
  assert.deepEqual(only.matches, [business])
  assert.deepEqual(only.shown, [business])
  assert.deepEqual(
    networkNodes(edges, [2, 3], "", person).shown.map((e) => e.node),
    [school, company],
  )
  assert.deepEqual(networkNodes(edges, [], "", business), { matches: [], shown: [], start: 0 })
  assert.deepEqual(networkNodes(edges, [1, 2, 3], "", null).shown, edges)
})

test("periods use observed years, skip undated work, rank topics and break citation ties by year", () => {
  const periods = researchPeriods(papers, directions.byPaper)
  assert.deepEqual(
    periods.map((p) => [p.years, p.count, p.featured.id]),
    [
      ["2016–2019", 3, "W2"],
      ["2022–2025", 2, "W5"],
    ],
  )
  assert.deepEqual(
    periods[0].leading.map(([g, n]) => [g.name, n]),
    [
      ["Design", 2],
      ["Geography", 1],
    ],
  )
  assert.deepEqual(
    periods[1].leading.map(([g, n]) => [g.name, n]),
    [["Design", 1]],
  )
  assert.equal(yearRange(yearsOf(papers.slice(-2))), "2025")
  assert.equal(yearRange(yearsOf([])), "—")
  assert.deepEqual(researchPeriods(papers.slice(-2), directions.byPaper), [])
  assert.equal(featuredPaper(papers), papers.at(-1))
  assert.equal(featuredPaper([]), null)
})

test("the table retains category filters, stable sort and a pinned selection across pages", () => {
  const data = Array.from({ length: 23 }, (_, i) => ({
    node: { id: "A" + (i + 10), display_name: "Person " + i },
    papers: [{ publication_year: 2000 + i }],
  }))
  const undated = { node: { id: "I30", type: "education", display_name: "School" }, papers: [{}] }
  const list = [undated, ...data, { node: company, papers }]
  const first = networkNodes(list, [1, 2], "", null, "name", false)
  assert.equal(first.matches.length, 24)
  assert.deepEqual(first.shown, [...data.slice(0, pageSize), undated])
  const next = networkNodes(list, [1, 2], "", data[4], "name", false, pageSize)
  assert.deepEqual(next.shown, [...data.slice(pageSize, 2 * pageSize), data[4]])
  assert.equal(next.start, pageSize)
  const last = networkNodes(list, [1, 2], "", data[20], "years", false, 18)
  assert.deepEqual(last.shown, [...data.slice(18), undated])
  const descending = networkNodes(list, [1, 2], "", null, "years", true)
  assert.equal(descending.matches[0], data.at(-1))
  assert.equal(descending.matches.at(-1), undated)
  assert.deepEqual(
    networkNodes(list, [2, 3], "", data[0], "count", false, 10).shown.map((e) => e.node.id),
    ["I30", company.id],
  )
  assert.equal(list[0], undated)
})

test("annual bars share the peak per node and ignore undated papers", () => {
  const one = { papers: [papers[0], papers[1], papers[2], papers[5]] }
  const two = { papers: [papers[1], papers[4]] }
  assert.deepEqual(annualActivity([one, two]), { years: [2016, 2019, 2025], peak: 2 })
  assert.deepEqual(annualActivity([{ papers: [papers[5]] }]), { years: [], peak: 0 })
})

test("extra connections use shared works in the current sample, never matching names or years alone", () => {
  const a = { node: colleague, papers: [papers[0], papers[1]] }
  const b = { node: school, papers: [papers[0], papers[1], papers[2]] }
  const c = { node: company, papers: [papers[0]] }
  const d = { node: { ...colleague, id: "A6" }, papers: [papers[2]] }
  assert.deepEqual(
    [...sharedPapers([a, b, c, d], a)],
    [
      [b, 2],
      [c, 1],
    ],
  )
  assert.equal(sharedPapers([a, b, c, d], null).size, 0)
  const { links, selected } = exploreSample(
    papers,
    directions,
    edges,
    { year: 2016, span: 1 },
    colleague.id,
  )
  assert.equal([...sharedPapers(links, selected).values()][0], 1)
})

test("initial graph positions stay clear of each other and leave room for the outer labels", () => {
  const pair = networkLayout(2).points
  assert.ok(pair[0].y < 50 && pair[1].y > 50)
  assert.ok(pair[0].x >= 30 && pair[1].x <= 70)
  for (let n = 1; n <= 13; n++) {
    const { points, height, rx, ry } = networkLayout(n)
    assert.equal(points.length, n)
    for (const [i, { x, y }] of points.entries()) {
      if (n > 2) assert.ok(Math.abs(((x - 50) / rx) ** 2 + ((y - 50) / ry) ** 2 - 1) < 1e-8)
      assert.ok(x >= 23 && x <= 77)
      assert.ok(Math.abs(x - 50) >= 11)
      assert.ok((Math.min(y, 100 - y) * height) / 100 >= 36)
      if (i >= 2) assert.ok(((y - points[i - 2].y) * height) / 100 >= 60)
    }
  }
})
