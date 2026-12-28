import test from "node:test"
import assert from "node:assert/strict"
import {
  planSearch,
  resultKind,
  filterCandidates,
  loadMoreAuthors,
  namesakes,
  openReviewLink,
  searchPage,
  recentSearches,
  loadHistory,
  saveHistory,
} from "../search.mjs"
import { RateLimit } from "../openalex.mjs"

const author = { id: "A1", display_name: "Yinceshi Pin", works_count: 10 }
const institution = { id: "I2", display_name: "Tsinghua University", works_count: 300 }
const topic = { id: "T3", display_name: "Vision", works_count: 200 }
const paper = { id: "W4", display_name: "Learning vision", authorships: [] }
const records = { authors: author, institutions: institution, topics: topic, works: paper }

test("same-name candidates expose the matched institution or topic even outside the summary", () => {
  const candidate = (id, institution, topic) => ({
    detail: "Current College",
    entity: {
      id,
      display_name: "First Byline",
      orcid: "orcid-" + id,
      affiliations: ["First College", "Second College", institution].map((display_name) => ({
        institution: { display_name },
      })),
      topics: ["Geography", "Economics", "Cities", topic].map((display_name) => ({ display_name })),
    },
  })
  const hits = [candidate("A1", "Hill College", "Tourism"), candidate("A2", "Bay School", "Rivers")]
  assert.equal(filterCandidates(hits, "byline").length, 2)
  assert.equal(filterCandidates(hits, "ORCID-A1")[0].hit, hits[0])
  for (const term of ["bay school", "rivers"]) {
    const results = filterCandidates(hits, term)
    assert.equal(results.length, 1)
    assert.equal(results[0].hit, hits[1])
    assert.ok(results[0].evidence.toLowerCase().includes(term))
  }
  assert.equal(filterCandidates(hits, "unknown").length, 0)
})

test("history deduplicates with filters, preserves distinct affiliations and stores only search fields", () => {
  const first = { query: "Example", kind: "author", affiliation: "Delta University" }
  const other = { ...first, affiliation: "East College" }
  let items = recentSearches([], first)
  items = recentSearches(items, other)
  items = recentSearches(items, { ...first, query: "  EXAMPLE ", apiKey: "never persist" })
  assert.deepEqual(items, [{ ...first, query: "EXAMPLE" }, other])
  assert.equal(recentSearches(items, { ...first, query: " " }), items)
  for (let i = 0; i < 31; i++) items = recentSearches(items, { query: "q" + i, kind: "auto" })
  assert.equal(items.length, 30)
  assert.equal(items[0].query, "q30")
  assert.equal(items.at(-1).query, "q1")
})

test("history can be cleared and remains usable if local storage is invalid or restricted", (t) => {
  const store = new Map()
  const previous = globalThis.window
  t.after(() => {
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  })
  globalThis.window = {
    localStorage: {
      getItem: (key) => store.get(key),
      setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    },
  }
  const entry = { query: "Coasts", kind: "topic", affiliation: "" }
  saveHistory([entry])
  assert.deepEqual(loadHistory(), [entry])
  const key = [...store.keys()][0]
  store.set(key, JSON.stringify([null, { query: "x", kind: "other" }, { ...entry, token: "exclude" }]))
  assert.deepEqual(loadHistory(), [entry])
  store.set(key, "{")
  assert.deepEqual(loadHistory(), [])
  saveHistory([])
  assert.equal(store.size, 0)
  Object.defineProperty(window, "localStorage", {
    get() {
      throw Error("restricted")
    },
  })
  assert.doesNotThrow(() => saveHistory([entry]))
  assert.deepEqual(loadHistory(), [])
})

function reader(calls) {
  return async (url) => {
    const req = new URL(url)
    calls.push(req)
    const [, endpoint, id] = req.pathname.split("/")
    const record = records[endpoint]
    return id ? record : { results: [record] }
  }
}

test("ambiguous searches merge all types, rank exact matches first and retain paper details", async () => {
  const calls = []
  const page = await searchPage(planSearch({ query: " Vision " }), reader(calls))
  assert.equal(page.query, "Vision")
  assert.equal(calls.length, 4)
  assert.ok(calls.every((url) => url.hostname === "api.openalex.org"))
  assert.deepEqual(page.hits.map(resultKind), ["topic", "author", "institution", "paper"])
  assert.equal(page.hits.at(-1).paper, paper)
})

test("auto and author searches find full names past the old cutoff without merging namesakes", async () => {
  const query = "Example Author"
  const rows = Array.from({ length: 120 }, (_, i) => ({
    id: "A" + i,
    display_name: "Example Middle Author",
  }))
  rows[2].display_name = "Author Example"
  rows[18] = { id: "A18", display_name: "Example Author", orcid: "0000-0000-0000-0001" }
  rows[79] = {
    id: "A79",
    display_name: "EXAMPLE  AUTHOR",
    orcid: "0000-0000-0000-0028",
    last_known_institutions: [{ display_name: "Lake College" }],
    topics: [{ display_name: "Bioinformatics and Statistics" }],
  }
  for (const kind of ["auto", "author"]) {
    const calls = []
    const page = await searchPage(planSearch({ query, kind }), async (url) => {
      const { pathname, searchParams } = new URL(url)
      calls.push(pathname)
      if (pathname !== "/authors") return { results: [] }
      assert.equal(searchParams.get("search"), query)
      assert.equal(searchParams.get("per_page"), "100")
      assert.ok(searchParams.get("select").includes("orcid"))
      return { results: rows.slice(0, Number(searchParams.get("per_page"))) }
    })
    assert.equal(calls[0], "/authors")
    assert.equal(calls.filter((path) => path === "/authors").length, 1)
    if (kind === "author") assert.equal(calls.length, 1)
    const exact = namesakes(page)
    assert.deepEqual(
      exact.map((hit) => hit.entity.id),
      ["A18", "A79"],
    )
    assert.deepEqual(page.hits.slice(0, 2), exact)
    assert.match(exact[1].detail, /Lake College.*Bioinformatics.*0000-0000-0000-0028/)
    for (const term of ["Lake College", "生物信息学", "0000-0000-0000-0028"])
      assert.deepEqual(
        filterCandidates(exact, term).map(({ hit }) => hit.entity.id),
        ["A79"],
      )
  }
})

test("more authors keep mixed results, deduplicate by ID and expose later exact matches", async () => {
  const query = "Example Author"
  const first = Array.from({ length: 100 }, (_, i) => ({
    id: "A" + i,
    display_name: i === 0 ? query : "Example Middle Author",
  }))
  const next = { id: "A100", display_name: query, topics: [{ display_name: "Geography" }] }
  for (const kind of ["auto", "author"]) {
    const plan = planSearch({ query, kind })
    const page = await searchPage(plan, async (address) => {
      const { pathname } = new URL(address)
      if (pathname === "/authors") return { meta: { count: 102 }, results: first }
      return { results: pathname === "/works" ? [paper] : [] }
    })
    assert.equal(page.moreAuthors.total, 102)
    assert.equal(namesakes(page).length, 1)
    const second = await loadMoreAuthors(page, async (address) => {
      const url = new URL(address)
      assert.equal(url.pathname, "/authors")
      assert.equal(url.searchParams.get("search"), query)
      assert.equal(url.searchParams.get("page"), "2")
      return { meta: { count: 102 }, results: [first[0], next] }
    })
    const all = { ...page, ...second }
    assert.equal(second.moreAuthors, null)
    assert.equal(second.hits.length, page.hits.length + 1)
    assert.deepEqual(second.hits.slice(0, 2), namesakes(all))
    assert.equal(filterCandidates(namesakes(all), "Geography")[0].hit.entity, next)
    assert.equal(second.hits.some((hit) => hit.paper === paper), kind === "auto")
    assert.equal(namesakes(page).length, 1)
  }
})

test("later author pages reuse resolved affiliations and retain the original local spelling", async () => {
  const plan = planSearch({ query: "拼音测试 @ Example College" })
  plan.scope.organization = { id: "https://ror.org/01abcde23" }
  const calls = []
  const read = async (address) => {
    const params = new URL(address).searchParams
    calls.push(params.get("page"))
    assert.equal(params.get("filter"), "affiliations.institution.ror:" + plan.scope.organization.id)
    assert.equal(params.get("search"), plan.scope.term)
    const results = Array.from({ length: 100 }, (_, i) => ({
      ...author,
      id: "A" + (calls.length * 100 + i),
    }))
    return { results, meta: { count: 201 } }
  }
  const page = await searchPage(plan, read)
  const second = await loadMoreAuthors(page, read)
  assert.deepEqual(calls, [null, "2"])
  assert.equal(second.moreAuthors.page, 3)
  assert.equal(second.hits.at(-1).localName, plan.scope.input)
  assert.equal(second.hits.at(-1).affiliation, plan.scope.affiliation)
  await assert.rejects(
    loadMoreAuthors(page, async () => {
      throw Error("Offline")
    }),
    /Offline/,
  )
  assert.equal(page.moreAuthors.page, 2)
})

test("OpenReview is an optional external link for empty paper searches only", () => {
  const query = "Model & data #2"
  const empty = { hits: [], term: query, form: { query } }
  const url = new URL(openReviewLink(empty))
  assert.equal(url.origin + url.pathname, "https://openreview.net/search")
  assert.equal(url.searchParams.get("term"), query)
  assert.equal(url.searchParams.get("source"), "forum")
  assert.equal(openReviewLink({ ...empty, hits: [{ paper }] }), undefined)
  for (const form of [{ query, kind: "author" }, { query: "A1" }, { query: "Test @ University" }])
    assert.equal(openReviewLink({ ...empty, form }), undefined)
})

test("scope uses the actual name when identifying exact matches", () => {
  const hits = ["Example Author", "Example Middle Author"].map((display_name, i) => ({
    entity: { id: "A" + i, display_name },
  }))
  const page = { hits, term: "Example Author · Bay University", scope: { term: "Example Author" } }
  assert.deepEqual(namesakes(page), [hits[0]])
})

test("translated names, schools, topics and titles use the relevant searches", async () => {
  for (const [query, paths, term, fallback] of [
    ["拼音测试", ["/authors"], "Yinceshi Pin", "author"],
    ["清华大学", ["/institutions"], "Tsinghua University", "affiliation"],
    ["单细胞", ["/topics", "/works"], "single-cell", "topic"],
    ["A paper about learning vision", ["/works", "/topics"], "A paper about learning vision", "paper"],
  ]) {
    const calls = []
    const plan = planSearch({ query })
    const page = await searchPage(plan, reader(calls))
    assert.deepEqual(
      calls.map((url) => url.pathname),
      paths,
    )
    assert.ok(calls.every((url) => url.searchParams.get("search") === term))
    assert.equal(plan.alternate.kind, fallback)
    if (query === "拼音测试") assert.equal(page.hits[0].localName, query)
  }
  for (const query of ["Deep learning for NLP", "RNA sequencing in mammals", "C++ programming"]) {
    const plan = planSearch({ query })
    assert.ok(!plan.scope)
    assert.ok(plan.kinds.includes("paper"))
  }
})

test("an unsuccessful pinyin lookup retries the original keyword and displays the right term", async () => {
  const plan = planSearch({ query: "量子计算" })
  const calls = []
  const page = await searchPage(plan, async (url) => {
    const req = new URL(url)
    calls.push(req.searchParams.get("search"))
    return { results: req.pathname === "/topics" ? [topic] : [] }
  })
  assert.deepEqual(calls, [plan.term, plan.query, plan.query])
  assert.equal(page.term, plan.query)
  assert.equal(resultKind(page.hits[0]), "topic")
})

test("identifiers take a single direct path even with previous advanced filters", async () => {
  for (const [query, path, fallback] of [
    ["A1", "/authors/A1", null],
    ["https://openalex.org/I2/", "/institutions/I2", null],
    ["T3", "/topics/T3", null],
    ["W4", "/works/W4", null],
    ["https://doi.org/10.1234/test", "/works/https://doi.org/10.1234/test", "doi"],
    ["0000-0000-0000-0001", "/authors/https://orcid.org/0000-0000-0000-0001", "author"],
  ]) {
    const calls = []
    const plan = planSearch({ query, kind: "author", affiliation: "Example" })
    await searchPage(plan, reader(calls))
    assert.deepEqual(
      calls.map((url) => url.pathname),
      [path],
    )
    assert.equal(plan.alternate?.kind ?? null, fallback)
    assert.ok(!plan.scope)
  }
})

test("an explicit search type limits both providers and never broadens empty results", async () => {
  for (const [kind, path, fallback] of [
    ["author", "/authors", "author"],
    ["institution", "/institutions", "affiliation"],
    ["paper", "/works", "paper"],
    ["topic", "/topics", "topic"],
  ]) {
    const plan = planSearch({ kind, query: "Example" })
    const calls = []
    const page = await searchPage(plan, async (url) => {
      calls.push(new URL(url).pathname)
      return { results: [] }
    })
    assert.deepEqual(calls, [path])
    assert.equal(plan.alternate.kind, fallback)
    assert.deepEqual(page.hits, [])
  }
  assert.equal(planSearch({ kind: "paper", query: "拼音测试" }).term, "拼音测试")
  assert.ok(!planSearch({ kind: "topic", query: "Test Author @ NRI" }).scope)
})

test("a partial failure preserves matches, while cancellation and full rate limits propagate", async () => {
  const plan = planSearch({ query: "单细胞" })
  const limited = new RateLimit(Date.now() + 5000, true, "OpenAlex")
  const partial = async (url) => {
    if (new URL(url).pathname === "/works") throw limited
    return { results: [topic] }
  }
  const page = await searchPage(plan, partial)
  assert.equal(page.hits.length, 1)
  assert.equal(page.hits[0].partial, true)
  await assert.rejects(
    searchPage(plan, async () => {
      throw limited
    }),
    RateLimit,
  )
  await assert.rejects(
    searchPage(plan, async (url) => {
      if (new URL(url).pathname === "/works") throw new DOMException("Cancelled", "AbortError")
      return { results: [topic] }
    }),
    { name: "AbortError" },
  )
})
