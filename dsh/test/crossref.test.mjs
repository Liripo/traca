import test from "node:test"
import assert from "node:assert/strict"
import {
  alternateHit,
  alternateQuery,
  crossref,
  selectedProfile,
  supplementAuthors,
} from "../crossref.mjs"
import { orcidId, sourceLink, timeline } from "../analysis.mjs"
import { analyzeDirections, relations } from "../../skills/traca/scripts/alex.ts"
import { candidates, createReader, RateLimit } from "../openalex.mjs"

const record = {
  DOI: "10.1234/Study",
  title: ["A <i>sample</i> title"],
  published: { "date-parts": [[2023, 1, 3]] },
  author: [
    { given: "Yin-Ce-Shi", family: "Pin" },
    { given: "Example", family: "Collaborator", affiliation: [{ name: "Example University" }] },
  ],
}

test("Crossref requires a search term or DOI, not an OpenAlex identifier", () => {
  for (const id of ["A123", "https://openalex.org/W123", "I123", "T123"])
    assert.equal(alternateQuery(0, id), null)
  const hit = {
    entity: { id: "https://openalex.org/A123", display_name: "Yinceshi Pin" },
    localName: "拼音测试",
  }
  assert.deepEqual(alternateHit(hit), alternateQuery(0, "拼音测试"))
  assert.equal(alternateHit({ entity: { id: "W123" } }), null)
})

test("a transliterated name must be reviewed, excludes reversed names and deduplicates DOI", async () => {
  const page = await crossref(alternateQuery(0, "拼音测试"), async (url) => {
    const request = new URL(url)
    assert.equal(request.origin, "https://api.crossref.org")
    assert.equal(request.searchParams.get("query.author"), "Yinceshi Pin")
    return {
      message: {
        items: [
          record,
          { ...record, DOI: "10.1234/study" },
          { ...record, DOI: "10.1234/reversed", author: [{ given: "Pin", family: "Yinceshi" }] },
          { ...record, DOI: "10.1234/unrelated", author: [{ given: "Yin", family: "Pin" }] },
          { title: ["No DOI"] },
        ],
      },
    }
  })
  assert.equal(page.hit, undefined)
  assert.equal(page.review.pending.length, 1)
  assert.equal(selectedProfile(page, new Set()), null)
  const result = selectedProfile(page, new Set(["https://doi.org/10.1234/Study"]))
  assert.equal(result.hit.localName, "拼音测试")
  assert.equal(result.manual, true)
  assert.equal(result.papers.length, 1)
  assert.equal(result.papers[0].display_name, "A sample title")
  assert.equal(result.papers[0].publication_date, "2023-01-03")
  assert.equal(timeline(result.papers, 1).columns[0].papers.length, 1)
  assert.match(sourceLink(result.hit.entity), /^https:\/\/search\.crossref\.org\//)
  const edges = relations(result.papers, result.hit.entity, 0)
  assert.deepEqual(
    edges.map((e) => e.node.display_name),
    ["Example Collaborator", "Example University"],
  )
  assert.equal(alternateHit({ entity: edges[0].node }).kind, "author")
  assert.equal(alternateHit({ entity: edges[1].node }).kind, "affiliation")
})

const id1 = "0000-0000-0000-0036"
const id2 = "0000-0000-0000-0044"
const byline = (ORCID, name) => ({
  given: "Test",
  family: "Author",
  ORCID,
  affiliation: name ? [{ name }] : [],
})
const work = (tag, ...author) => ({ ...record, DOI: "10.1234/" + tag, author })
const affiliated = (ORCID, name = "Lake College") => ({
  given: "Example",
  family: "Author",
  ORCID,
  affiliation: [{ name }],
})
const collaborator = { given: "Another", family: "Collaborator", ORCID: id2 }

test("an author search shows distinct ORCIDs before fetching ordinary bylines", async () => {
  const spec = alternateQuery(0, "Example Author @ Lake College")
  const queries = []
  const read = async (url) => {
    const p = new URL(url).searchParams
    assert.equal(p.get("query.author"), "Example Author")
    assert.equal(p.get("query.affiliation"), "Lake College")
    queries.push(p.get("filter"))
    const items = p.has("filter")
      ? [
          work("first", affiliated(id1), collaborator),
          work("manual", affiliated(), collaborator),
          work("elsewhere", affiliated(id2, "River Institute")),
        ]
      : [
          work("FIRST", affiliated(id1)),
          work("second", affiliated(id2)),
          work("third", affiliated(id2)),
          work("fourth", affiliated()),
        ]
    return { message: { items } }
  }
  const first = await crossref(spec, read)
  assert.deepEqual(queries, ["has-orcid:true"])
  assert.deepEqual(
    first.review.groups.map((g) => g.author.orcid),
    [id1],
  )
  assert.equal(first.review.pending.length, 1)
  const { review } = await supplementAuthors(first.supplement, read)
  assert.deepEqual(queries, ["has-orcid:true", null])
  assert.equal(review.sample, 6)
  assert.equal(review.matched, 5)
  assert.deepEqual(
    review.groups.map((g) => [g.author.orcid, g.papers.length]),
    [
      [id1, 1],
      [id2, 2],
    ],
  )
  assert.equal(review.pending.length, 2)
  assert.equal(first.review.groups.length, 1)
})

test("a coauthor's ORCID cannot prevent fallback to a full name search", async () => {
  const page = await crossref(alternateQuery(0, "Example Author"), async (url) => ({
    message: {
      items: new URL(url).searchParams.has("filter")
        ? [work("manual", affiliated(), collaborator)]
        : [work("exact", affiliated(id1)), work("manual", affiliated(), collaborator)],
    },
  }))
  assert.equal(page.supplement, undefined)
  assert.deepEqual(
    page.review.groups.map((g) => g.author.orcid),
    [id1],
  )
  assert.equal(page.review.pending.length, 1)
  assert.equal(page.review.sample, 2)
})

test("supplement failures keep manual evidence but never swallow cancellation or invent matches", async () => {
  const spec = alternateQuery(0, "Example Author")
  const reader = (items, error) => async (url) => {
    if (new URL(url).searchParams.has("filter")) return { message: { items } }
    throw error
  }
  const items = [work("manual", affiliated(), collaborator)]
  const limited = new RateLimit(Date.now() + 1000, false, "Crossref")
  const page = await crossref(spec, reader(items, limited))
  assert.equal(page.partialAuthors, true)
  assert.equal(page.review.pending.length, 1)
  await assert.rejects(crossref(spec, reader([], limited)), RateLimit)
  const cancelled = new DOMException("Cancelled", "AbortError")
  await assert.rejects(crossref(spec, reader(items, cancelled)), { name: "AbortError" })
})

const namesakes = [
  work("one", byline("https://orcid.org/" + id1, "University A"), {
    given: "Sample",
    family: "Coauthor",
    affiliation: [{ name: "University B" }],
  }),
  work("two", byline(id2, "University A")),
  work("joint", byline(id1), byline(id2)),
  work("unclaimed", byline(undefined, "University A")),
  work("invalid", byline("0000-0000-0000-0035")),
  work("reverse", { given: "Author", family: "Test" }),
  work("other", { given: "Test", family: "Authors" }),
  work("twice", byline(), byline()),
]

test("Namesakes stay separated by ORCID even with a shared affiliation or shared paper", async () => {
  const page = await crossref(alternateQuery(0, "Test Author"), async () => ({
    message: { items: namesakes },
  }))
  const { groups, pending } = page.review
  assert.equal(page.review.sample, 8)
  assert.equal(page.review.matched, 6)
  assert.equal(page.papers, undefined)
  assert.deepEqual(
    groups.map((g) => g.author.orcid),
    [id1, id2],
  )
  assert.deepEqual(
    groups.map((g) => g.papers.length),
    [2, 2],
  )
  assert.deepEqual([...groups[0].institutions], ["University A"])
  assert.deepEqual([...groups[0].coauthors], ["Sample Coauthor"])
  assert.equal(pending.length, 3)
  assert.equal(pending[2].ambiguous, true)
  const manual = selectedProfile(page, new Set([pending[0].papers[0].id, groups[1].papers[0].id]))
  assert.deepEqual(
    manual.papers.map((p) => p.doi),
    ["https://doi.org/10.1234/unclaimed"],
  )
})

test("an ORCID lookup rechecks authorship and keeps another same-name author distinct in the graph", async () => {
  const spec = alternateQuery(0, "https://orcid.org/" + id1)
  assert.equal(spec.orcid, id1)
  const page = await crossref(spec, async (url) => {
    const params = new URL(url).searchParams
    assert.equal(params.get("filter"), "orcid:" + id1)
    assert.equal(params.has("query.author"), false)
    return {
      message: {
        items: [...namesakes, work("variant", { given: "T.", family: "Author", ORCID: id1 })],
      },
    }
  })
  assert.equal(page.hit.entity.orcid, id1)
  assert.equal(page.hit.affiliation, "University A")
  assert.equal(page.hit.localName, undefined)
  assert.deepEqual(
    page.papers.map((p) => p.doi.split("/").pop()),
    ["one", "joint", "variant"],
  )
  const edge = relations(page.papers, page.hit.entity, 1).find(
    (e) => e.node.display_name === "Test Author",
  )
  assert.equal(edge.node.orcid, id2)
  assert.equal(alternateHit({ entity: edge.node }).orcid, id2)
  const empty = await crossref(spec, async () => ({ message: { items: [namesakes[1]] } }))
  assert.equal(empty.hit, undefined)
  assert.deepEqual(empty.hits, [])
})

test("a selected institution stays visible only with supporting bylines for that ORCID", async () => {
  const read = async () => ({
    message: {
      items: [
        work("first", byline(id1, "Lake University"), {
          given: "Example",
          family: "Coauthor",
          affiliation: [{ name: "Oak College" }],
        }),
        work("second", byline(id1, "Lake University")),
        work("third", byline(id1, "Department of Economics, Hillside Institute")),
      ],
    },
  })
  const spec = alternateQuery(0, id1)
  const selected = await crossref({ ...spec, preferred: "Hillside Institute" }, read)
  assert.equal(selected.hit.affiliation, "Hillside Institute")
  assert.equal(selected.papers.length, 3)
  assert.deepEqual(selected.hit.bylineNames, [
    "Lake University",
    "Department of Economics, Hillside Institute",
  ])
  const unrelated = await crossref({ ...spec, preferred: "Oak College" }, read)
  assert.equal(unrelated.hit.affiliation, "Lake University")
})

test("ORCID input resolves one OpenAlex author and retains that identity during fallback", async () => {
  assert.equal(orcidId("orcid: 0000-0000-0000-001x"), "0000-0000-0000-001X")
  assert.equal(orcidId("https://other.example/" + id1), null)
  assert.equal(orcidId("0000-0000-0000-0035"), null)
  const author = {
    id: "https://openalex.org/A123",
    display_name: "Test Author",
    orcid: "https://orcid.org/" + id1,
  }
  const result = await candidates(0, id1, async (url) => {
    assert.equal(url, "https://api.openalex.org/authors/https://orcid.org/" + id1)
    return author
  })
  assert.equal(result.length, 1)
  assert.equal(alternateHit(result[0]).orcid, id1)
  assert.deepEqual(await candidates(0, id2, async () => author), [])
})

test("the first nonempty Crossref subject wins over title words and venue", async () => {
  const item = {
    ...record,
    title: ["Network analysis of semantic evolution in languages"],
    "container-title": ["Journal of Linguistics"],
    subject: [" ", "Historical semantics", "Cognitive science"],
  }
  const page = await crossref(alternateQuery(1, record.DOI), async () => ({ message: item }))
  const evidence = analyzeDirections([page.paper]).byPaper.get(page.paper)
  assert.equal(evidence.name, "Historical semantics")
  assert.equal(evidence.origin, "source")
})

test("paper, topic, affiliation and DOI searches use the relevant Crossref field", async () => {
  for (const [mode, q, field, term] of [
    [0, "清华大学", "affiliation", "Tsinghua University"],
    [2, "单细胞", "title", "single-cell"],
    [1, "A sample title", "title", "A sample title"],
  ]) {
    const page = await crossref(alternateQuery(mode, q), async (url) => {
      assert.equal(new URL(url).searchParams.get("query." + field), term)
      return { message: { items: [record] } }
    })
    assert.equal(page.source, "crossref")
    if (mode === 1) assert.equal(sourceLink(page.hits[0].paper), "https://doi.org/10.1234/Study")
    else assert.equal(page.hit.localName, q)
  }
  const { paper } = await crossref(
    alternateQuery(1, "https://doi.org/10.1234/Study"),
    async (url) => {
      assert.equal(url, "https://api.crossref.org/works/10.1234%2FStudy")
      return { message: record }
    },
  )
  assert.equal(sourceLink(paper), "https://doi.org/10.1234/Study")
  assert.equal(paper.authorships[0].author.source, "crossref")
})

test("rapid Crossref searches start at least a second apart and deduplicate repeated queries", async () => {
  const starts = []
  const client = createReader({
    service: "Crossref",
    online: () => true,
    fetcher: async () => {
      starts.push(Date.now())
      return Response.json({ message: { items: [] } })
    },
  })
  const read = client.forSignal(new AbortController().signal)
  await Promise.all(["Pin", "Pin", "Example"].map((term) => crossref(alternateQuery(0, term), read)))
  // Two distinct names, each with an ORCID search and an ordinary search.
  assert.equal(starts.length, 4)
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 1000)
})

test("Crossref rate limiting pauses the fallback without retrying", async () => {
  let requests = 0
  const client = createReader({
    service: "Crossref",
    online: () => true,
    fetcher: async () => {
      requests++
      return new Response(null, { status: 429, headers: { "Retry-After": "2" } })
    },
  })
  const read = client.forSignal(new AbortController().signal)
  for (const term of ["Pin", "Example"]) {
    await assert.rejects(
      crossref(alternateQuery(0, term), read),
      (e) => e instanceof RateLimit && e.service === "Crossref",
    )
  }
  assert.equal(requests, 1)
})
