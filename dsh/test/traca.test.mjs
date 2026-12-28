import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { authorTerm, timeline, sourceLink } from "../analysis.mjs"
import { lookup, queryTerm, relations, shortId } from "../../skills/traca/scripts/alex.ts"

const record = (id, display_name, type) => ({ id: "https://openalex.org/" + id, display_name, type })
const paper = (id, publication_year) => ({
  ...record(id, "Image classification"),
  publication_year,
  authorships: [],
  primary_topic: record("T1", "Computer vision"),
})

test("Chinese scholar candidates use pinyin only for the combined person and institution search", () => {
  assert.equal(authorTerm("拼音测试", 0), "Yinceshi Pin")
  assert.equal(authorTerm("拼音测试", 1), "拼音测试")
  assert.equal(queryTerm(authorTerm("清华大学", 0)), "Tsinghua University")
  assert.equal(queryTerm(authorTerm("单细胞", 2)), "single-cell")
})

test("time bins preserve paper identities and keep undated works out of year counts", () => {
  const papers = [paper("W1", 2023), paper("W2", 2021), paper("W3", 2022), paper("W4", null)]
  const { columns, rows, undated } = timeline(papers, 2)
  assert.deepEqual(
    columns.map((c) => c.label),
    ["2021–22", "2023"],
  )
  assert.deepEqual(
    columns.map((c) => c.papers.length),
    [2, 1],
  )
  assert.deepEqual(rows[0].cells.get(0).map(shortId), ["W2", "W3"])
  assert.equal(undated, true)
  assert.equal(timeline([papers[3]], 1).columns.length, 0)
})

test("a shared affiliation counts once per paper and never duplicates the center", () => {
  const author = record("A1", "One"),
    coauthor = record("A2", "Two")
  const school = record("I1", "School", "education"),
    company = record("I2", "Company", "company")
  const work = {
    ...paper("W1", 2020),
    authorships: [
      { author, institutions: [school] },
      { author: coauthor, institutions: [school, company] },
    ],
  }
  const links = relations([work], author, 0)
  assert.deepEqual(links.map((l) => shortId(l.node)).sort(), ["A2", "I1", "I2"])
  assert.equal(links.find((l) => l.node.id === school.id).papers.length, 1)
  assert.equal(relations([work], author, 3)[0].node.id, company.id)
})

test("a network failure never substitutes offline search results", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("unreachable")
  })
  await assert.rejects(lookup(2, "单细胞", new AbortController().signal), /unreachable/)
  await assert.rejects(lookup(2, "单细胞", new AbortController().signal), /unreachable/)
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(fetch.mock.calls[0].arguments[1].cache, "no-store")
})

test("source buttons only follow DOI or OpenAlex links", () => {
  const w = paper("W7", 2023)
  assert.equal(sourceLink({ ...w, doi: "javascript:alert(1)" }), w.id)
  const doi = "https://doi.org/10.1234/abc"
  assert.equal(sourceLink({ ...w, doi }), doi)
})

test("the built DSH plugin includes the panel, client, artwork and both locales", async () => {
  const root = new URL("../../dist/traca/", import.meta.url)
  const read = (file) => readFileSync(new URL(file, root), "utf8")
  const pkg = JSON.parse(read("package.json"))
  assert.ok(read(pkg.dsh.bundle.patch).includes(pkg.name))
  const client = read(pkg.exports["./client"])
  assert.ok(client.includes("sidebar.panellist"))
  assert.ok(read(pkg.exports["./icon"]).includes("<svg"))
  for (const lang of ["zh", "en"]) assert.ok(JSON.parse(read("locale/" + lang + ".json")).meta.title)
  const host = await import(new URL(pkg.exports["."], root))
  assert.equal(host.apply({}), undefined)
})
