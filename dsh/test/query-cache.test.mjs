import assert from "node:assert/strict"
import test from "node:test"
import { createQueryCache } from "../query-cache.mjs"
import { createReader } from "../openalex.mjs"
import { planSearch, requestPage, searchKey, searchLookup } from "../search.mjs"

const day = 24 * 60 * 60 * 1000
const signal = () => new AbortController().signal
const lookup = (query, kind, affiliation) => ({ key: searchKey({ query, kind, affiliation }) })
const result = (id) => ({ hits: [{ entity: { id } }] })
const fixture = () => {
  const state = { time: 1000, online: true }
  const cache = createQueryCache({ now: () => state.time, online: () => state.online })
  return { state, cache, read: (ref) => cache.read(ref, signal()) }
}

test("an older short author list cannot mask new matches or invalidate unrelated queries", async () => {
  const { cache, read } = fixture()
  for (const form of [
    { query: "Example Author" },
    { query: "Example Author", kind: "author" },
    { query: "Example Author", kind: "author", affiliation: "North College" },
    { query: "Example Author", kind: "paper" },
    { query: "A12" },
  ]) {
    const legacy = { key: searchKey(form) }
    const current = searchLookup(form, planSearch(form))
    await cache.write(legacy, result("old"))
    if (form.kind === "paper" || form.query === "A12") {
      assert.deepEqual((await read(current)).result, result("old"))
    } else {
      assert.equal(await read(current), undefined)
      await cache.write({ ...legacy, variant: "authors:100" }, result("unpaged"))
      assert.equal(await read(current), undefined)
      await cache.write(current, result("new"))
      assert.deepEqual((await read(current)).result, result("new"))
      assert.equal(await read(legacy), undefined)
    }
  }
})

test("the five most recently used searches are kept, with filters in their identity", async () => {
  const { cache, read } = fixture()
  const keys = [
    lookup("Example", "author", "North College"),
    lookup("Example", "author", "East College"),
    lookup("Example", "institution"),
    lookup("Example", "paper"),
    lookup("Example"),
    lookup("Example", "topic"),
  ]
  for (let i = 0; i < 5; i++) await cache.write(keys[i], result(i))
  assert.deepEqual((await read(lookup(" EXAMPLE ", "author", "north college "))).result, result(0))
  await cache.write(keys[5], result(5))
  assert.equal(await read(keys[1]), undefined)
  for (const i of [0, 2, 3, 4, 5]) assert.deepEqual((await read(keys[i])).result, result(i))
})

test("reads never extend the 24-hour lifetime, while a fresh result starts its own clock", async () => {
  const { cache, read, state } = fixture()
  const a = lookup("A20")
  const b = lookup("A21")
  await cache.write(a, result(1))
  await cache.write(b, result(2))
  state.time += day - 1
  assert.equal((await read(a)).savedAt, 1000)
  await cache.write(b, result(3))
  state.time++
  assert.equal(await read(a), undefined)
  assert.deepEqual((await read(b)).result, result(3))
  state.time += day - 1
  assert.equal(await read(b), undefined)
})

test("a scoped choice and trajectory belong to their search, respect identity and disappear on refresh", async () => {
  const { cache, read, state } = fixture()
  const ref = lookup("Author A", "author", "College")
  const scope = { ...ref, slot: "scope", variant: "org-1" }
  const profile = { ...ref, slot: "profile", variant: "A3:latest" }
  await cache.write(ref, { choices: [{ id: "org-1" }] })
  state.time += 2000
  await cache.write(scope, result("A3"))
  await cache.write(profile, { papers: [{ id: "W2" }] })
  assert.equal(await read({ ...scope, variant: "org-2" }), undefined)
  assert.equal(await read({ ...profile, variant: "A3:cited" }), undefined)
  assert.equal((await read(profile)).result.papers[0].id, "W2")
  await cache.write(ref, result("A4"))
  assert.equal(await read(scope), undefined)
  assert.equal(await read(profile), undefined)
  await cache.write(profile, { papers: [{ id: "W3" }] })
  state.time += day
  assert.equal(await read(profile), undefined)
  await cache.write(scope, result("A5"))
  assert.equal(await read(scope), undefined)
})

test("Crossref author sets survive a cache hit without restoring edits or refetching supplements", async () => {
  const { cache, read } = fixture()
  const ref = lookup("Author B", "author")
  const review = { groups: [{ institutions: new Set(["College"]) }] }
  await cache.write(ref, { review, supplement: {} }, true)
  assert.equal(await read(ref), undefined)
  await cache.write(ref, { review, source: "crossref" }, true)
  const first = await read(ref)
  assert.ok(first.fallback)
  first.result.review.groups[0].institutions.clear()
  assert.deepEqual((await read(ref)).result.review, review)
  await cache.write(ref, { review: {}, partialAuthors: true })
  assert.deepEqual((await read(ref)).result.review, review)
})

test("cancellation, partial results, empty searches and offline requests cannot supply cached answers", async () => {
  const { state, cache, read } = fixture()
  const ref = lookup("T33")
  await cache.write(ref, { hits: [] })
  await cache.write(ref, { hits: [{ partial: true }] })
  assert.equal(await read(ref), undefined)
  await cache.write(ref, result(1))
  const controller = new AbortController()
  const pending = cache.read(ref, controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: "AbortError" })
  const interrupted = read(ref)
  state.online = false
  await assert.rejects(interrupted, /Offline/)
  await assert.rejects(read(ref), /Offline/)
  await cache.write(ref, result(2))
  state.online = true
  assert.deepEqual((await read(ref)).result, result(1))
})

test("history deletion, clearing and eviction remove associated pages", async () => {
  const { cache, read } = fixture()
  const first = lookup("A10")
  const profile = { ...first, slot: "profile", variant: "A10" }
  const second = lookup("A11")
  await cache.write(first, result(1))
  await cache.write(profile, { papers: [{ id: "W1" }] })
  await cache.write(second, result(2))
  for (let n = 12; n <= 15; n++) await cache.write(lookup("A" + n), result(n))
  assert.equal(await read(profile), undefined)
  await cache.write(first, result(1))
  await cache.write(profile, { papers: [{ id: "W2" }] })
  await cache.write(second, result(2))
  await cache.retain(new Set([second.key]))
  assert.equal(await read(first), undefined)
  assert.equal(await read(profile), undefined)
  assert.deepEqual((await read(second)).result, result(2))
  await cache.clear()
  assert.equal(await read(second), undefined)
})

test("a partial refresh preserves a usable result but a complete empty response retires it", async () => {
  const { cache, read } = fixture()
  const ref = lookup("Bay")
  await cache.write(ref, result(1))
  await cache.write(ref, { hits: [{ partial: true }] })
  assert.deepEqual((await read(ref)).result, result(1))
  await cache.write(ref, { hits: [] })
  assert.equal(await read(ref), undefined)
})

test("a new operation bypasses URL reuse, including all endpoints in a combined search", async () => {
  const { cache, read } = fixture()
  const ref = lookup("Example")
  const task = { plan: planSearch({ query: "Example" }) }
  const calls = []
  const reader = createReader({
    online: () => true,
    fetcher: async (url) => {
      const path = new URL(url).pathname
      calls.push(path)
      const id = { "/authors": "A", "/works": "W", "/institutions": "I", "/topics": "T" }[path]
      return Response.json({
        results: [{ id: id + calls.length, display_name: "Example", authorships: [] }],
      })
    },
  })
  const search = () => requestPage(task, reader.forSignal(signal()))
  const first = await search()
  assert.equal(calls.length, 4)
  await cache.write(ref, first)
  assert.deepEqual((await read(ref)).result, first)
  const fresh = await search()
  assert.deepEqual(calls.slice(4), calls.slice(0, 4))
  assert.notDeepEqual(first.hits, fresh.hits)
  await cache.write(ref, fresh)
  assert.deepEqual((await read(ref)).result, fresh)
})
