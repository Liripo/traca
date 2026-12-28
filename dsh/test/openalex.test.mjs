import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  candidates,
  canSwitchSource,
  createOpenAlexReader,
  createReader,
  RateLimit,
  ServiceError,
} from "../openalex.mjs"
import { apply } from "../index.js"
import { authorTerm } from "../analysis.mjs"

const url = "https://api.openalex.org/topics?search=single-cell"
const ok = () =>
  Response.json({ results: [{ id: "https://openalex.org/T11289", display_name: "Single-cell" }] })
const limited = (reason, headers) => Response.json({ reason }, { status: 429, headers })
const session = (fetcher, online = () => true) =>
  createReader({ fetcher, online }).forSignal(new AbortController().signal)

test("the DSH bundle follows the host theme and keeps the optional key out of URLs", () => {
  const bundle = readFileSync(new URL("../../dist/traca/client.js", import.meta.url), "utf8")
  assert.match(bundle, /useTheme/)
  const host = readFileSync(new URL("../../dist/traca/index.js", import.meta.url), "utf8")
  assert.match(host, /Authorization/)
  assert.doesNotMatch(bundle, /Authorization|api_key=|切换主题|prefers-color-scheme/)
})

function connect(records = new Map(), kind = "owner") {
  let handler
  const credentials = {
    describeRecord: async (key) => ({ configured: records.has(key) }),
    readRecord: async (key) => records.get(key),
    async modifyRecord(key, change) {
      const value = await change(records.get(key))
      records.set(key, value)
      return value
    },
    deleteRecord: async (key) => records.delete(key),
  }
  apply({
    inject(_, start) {
      start({
        effect() {},
        get: (name) => (name === "credentials" ? credentials : undefined),
        connection: {
          rpc: {
            handle: (_, fn) => {
              handler = fn
            },
          },
        },
      })
    },
  })
  return {
    credentials,
    call(channel, method, payload, signal = new AbortController().signal) {
      assert.equal(channel, "/traca")
      return handler(method, payload, signal, { principal: { kind } })
    },
  }
}

test("changing credentials resets the old quota and invalidates the response cache", async (t) => {
  const calls = []
  t.mock.method(globalThis, "fetch", (address, options) => {
    calls.push([address, options.headers?.Authorization, options.redirect])
    return calls.length === 1 ? limited("daily_budget") : ok()
  })
  const client = createOpenAlexReader(connect(), { online: () => true })
  const read = client.forSignal(new AbortController().signal)
  await assert.rejects(read(url), RateLimit)
  await client.setApiKey(" first ")
  await read(url)
  await read(url)
  await client.setApiKey("second")
  await read(url)
  await client.setApiKey("")
  await read(url)
  assert.deepEqual(calls, [
    [url, undefined, undefined],
    [url, "Bearer first", "error"],
    [url, "Bearer second", "error"],
    [url, undefined, undefined],
  ])
})

test("the saved key survives new hosts and panels and removal survives the next restart", async (t) => {
  const records = new Map()
  const open = () => createOpenAlexReader(connect(records), { online: () => true })
  const auth = []
  t.mock.method(globalThis, "fetch", (_, options) => {
    auth.push(options.headers?.Authorization)
    return ok()
  })
  const first = open()
  assert.equal(await first.keyStatus(), "empty")
  assert.equal(await first.setApiKey("one"), "saved")
  assert.deepEqual([...records.keys()], ["traca/openalex"])
  const next = open()
  // Search immediately, even before the UI finishes checking stored credentials.
  await next.forSignal(new AbortController().signal)(url)
  assert.equal(await next.keyStatus(), "saved")
  assert.equal(await next.setApiKey("two"), "saved")
  const reopened = open()
  await reopened.forSignal(new AbortController().signal)(url)
  assert.equal(await reopened.setApiKey(""), "empty")
  assert.equal(records.size, 0)
  await open().forSignal(new AbortController().signal)(url)
  assert.deepEqual(auth, ["Bearer one", "Bearer two", undefined])
})

test("only the owner can manage the fixed record or query supported HTTPS endpoints", async (t) => {
  const records = new Map()
  const owner = connect(records)
  const guest = connect(records, "guest")
  const fetcher = t.mock.method(globalThis, "fetch", ok)
  const payload = { key: "example", url }
  for (const method of ["keyStatus", "saveKey", "removeKey", "openalex"]) {
    assert.equal((await guest.call("/traca", method, payload)).error.code, "forbidden")
  }
  assert.equal(records.size, 0)
  for (const key of ["", "a b", "demo\ninvalid", "a".repeat(513)]) {
    assert.equal((await owner.call("/traca", "saveKey", { key })).ok, false)
  }
  assert.deepEqual(await owner.call("/traca", "saveKey", payload), { ok: true, value: true })
  assert.deepEqual(await owner.call("/traca", "keyStatus", {}), { ok: true, value: true })
  for (const address of [
    "https://api.crossref.org/works",
    "https://api.ror.org/v2/organizations",
    "https://api.openalex.org.example.org/works",
    "http://api.openalex.org/works",
    "https://api.openalex.org/settings",
    url + "&api_key=override",
  ]) {
    assert.equal((await owner.call("/traca", "openalex", { url: address })).ok, false)
  }
  assert.equal(fetcher.mock.callCount(), 0)
  const nextPage = "https://api.openalex.org/authors?search=Example&per_page=100&page=2"
  assert.equal((await owner.call("/traca", "openalex", { url: nextPage })).ok, true)
  assert.equal(fetcher.mock.calls[0].arguments[0], nextPage)
})

test("a stale host, a guest and a disconnected host give distinct key status messages", async () => {
  const oldHost = {
    call: async () => ({
      ok: false,
      error: { code: "forbidden", message: "Traca classification unavailable" },
    }),
  }
  assert.equal(await createOpenAlexReader(oldHost).keyStatus(), "restart")
  const missing = {
    call: async () => {
      throw Error("transport failure for /traca/keyStatus: HTTP 404")
    },
  }
  assert.equal(await createOpenAlexReader(missing).keyStatus(), "restart")
  const guest = connect(new Map(), "guest")
  assert.equal(await createOpenAlexReader(guest).keyStatus(), "forbidden")
  assert.equal(await createOpenAlexReader(undefined).keyStatus(), "unavailable")
})

test("a new connection can recover a saved key after a failed status check", async (t) => {
  const records = new Map([["traca/openalex", { kind: "api-key", key: "demo" }]])
  const rpc = {
    call: async () => {
      throw Error("disconnected")
    },
  }
  const client = createOpenAlexReader(rpc, { online: () => true })
  assert.equal(await client.keyStatus(), "unavailable")
  rpc.call = connect(records).call
  assert.equal(await client.reloadKey(), "saved")
  const request = t.mock.method(globalThis, "fetch", ok)
  await client.forSignal(new AbortController().signal)(url)
  assert.equal(request.mock.calls[0].arguments[1].headers.Authorization, "Bearer demo")
})

test("a storage error does not confirm a change or disclose the original key", async () => {
  const rpc = connect()
  const client = createOpenAlexReader(rpc)
  const fail = async () => {
    throw Error("private storage details")
  }
  rpc.credentials.describeRecord = fail
  assert.equal(await client.keyStatus(), "unavailable")
  rpc.credentials.describeRecord = async () => ({ configured: false })
  assert.equal(await client.reloadKey(), "empty")
  await client.setApiKey("example")
  rpc.credentials.modifyRecord = rpc.credentials.deleteRecord = fail
  for (const value of ["replacement", ""]) {
    await assert.rejects(client.setApiKey(value), /OpenAlex unavailable/)
    assert.equal(await client.keyStatus(), "saved")
    assert.equal((await rpc.credentials.readRecord("traca/openalex")).key, "example")
  }
  assert.doesNotMatch(JSON.stringify(await rpc.call("/traca", "removeKey", {})), /private|example/)
})

test("authenticated errors preserve cooldowns and status codes without forwarding error bodies", async (t) => {
  const rpc = connect()
  const client = createOpenAlexReader(rpc, { online: () => true })
  await client.setApiKey("example")
  t.mock.method(globalThis, "fetch", () => limited("daily_budget", { "X-RateLimit-Reset": "900" }))
  const read = client.forSignal(new AbortController().signal)
  await assert.rejects(read(url), (e) => e.daily && e.until > Date.now() + 800000)
  await client.setApiKey("replacement")
  t.mock.method(globalThis, "fetch", () => Response.json({ error: "private" }, { status: 403 }))
  assert.deepEqual(await rpc.call("/traca", "openalex", { url }), {
    ok: true,
    value: { status: 403 },
  })
  await assert.rejects(read(url), (e) => e.status === 403 && canSwitchSource(e))
})

test("direct readers for public data never forward a key", async () => {
  for (const [service, address] of [
    ["Crossref", "https://api.crossref.org/works"],
    ["ROR", "https://api.ror.org/v2/organizations"],
    ["OpenAlex", "https://api.openalex.org.example.org/works"],
    ["OpenAlex", "http://api.openalex.org/works"],
    ["Crossref", url],
  ]) {
    let options
    const client = createReader({
      service,
      online: () => true,
      fetcher: (_, init) => {
        options = init
        return ok()
      },
    })
    await client.forSignal(new AbortController().signal)(address)
    assert.equal(options.headers, undefined)
    assert.equal(options.referrerPolicy, "no-referrer")
  }
})

test("switch only on OpenAlex service failures, never on abort, offline or a missing record", async () => {
  for (const status of [401, 403, 408, 429, 503]) {
    const read = session(() => Response.json({ reason: "daily_budget" }, { status }))
    await assert.rejects(read(url), canSwitchSource)
  }
  await assert.rejects(
    session(() => {
      throw new TypeError("Network")
    })(url),
    canSwitchSource,
  )
  assert.ok(canSwitchSource(new DOMException("timeout", "TimeoutError")))
  for (const error of [
    new DOMException("cancel", "AbortError"),
    new Error("Offline"),
    new ServiceError("OpenAlex", 400),
    new ServiceError("Crossref", 503),
    new RateLimit(0, false, "ROR"),
  ]) {
    assert.equal(canSwitchSource(error), false)
  }
  await assert.rejects(
    session(() => Response.json({}, { status: 404 }))(url),
    (error) => !canSwitchSource(error),
  )
})

test("two identical searches share one response, which is unavailable offline", async () => {
  let calls = 0
  let online = true
  const read = session(
    async (address, init) => {
      assert.equal(address, url)
      assert.equal(init.credentials, "omit")
      assert.equal(init.cache, "no-store")
      calls++
      return ok()
    },
    () => online,
  )
  const [a, b] = await Promise.all([read(url), read(url)])
  assert.equal(a, b)
  assert.equal(calls, 1)
  online = false
  await assert.rejects(read(url), /Offline/)
  online = true
  await read(url)
  assert.equal(calls, 2)
})

test("brief throttling honors Retry-After and retries only once", async () => {
  let calls = 0
  const read = session(async () => {
    calls++
    return calls === 1
      ? limited("requests_per_second", { "Retry-After": "0.05", "X-RateLimit-Reset": "7200" })
      : ok()
  })
  assert.equal((await read(url)).results.length, 1)
  assert.equal(calls, 2)
  const failed = session(async () => {
    calls++
    return limited("requests_per_second", { "Retry-After": "0.05" })
  })
  await assert.rejects(failed(url), RateLimit)
  assert.equal(calls, 4)
})

test("daily budget blocks new searches but still permits direct record lookup by ORCID", async () => {
  let calls = 0
  const read = session(async (address) => {
    calls++
    if (address.includes("/authors/https://orcid.org/"))
      return Response.json({
        id: "A42",
        orcid: "https://orcid.org/0000-0000-0000-0001",
        display_name: "Sample Author",
      })
    return limited("daily_budget", { "X-RateLimit-Reset": "1800" })
  })
  const now = Date.now()
  await assert.rejects(read(url), (e) => e.daily && e.until >= now + 1800000)
  await assert.rejects(read(url + "2"), RateLimit)
  assert.equal(calls, 1)
  const rows = await candidates(0, "0000-0000-0000-0001", read)
  assert.equal(rows[0].entity.id, "A42")
  await assert.rejects(read(url + "3"), RateLimit)
  assert.equal(calls, 2)
})

test("a burst cooldown also applies to single record lookups", async () => {
  let calls = 0
  const read = session(async () => {
    calls++
    return limited("requests_per_second", { "Retry-After": "4" })
  })
  await assert.rejects(read(url), RateLimit)
  await assert.rejects(read("https://api.openalex.org/authors/A42"), RateLimit)
  assert.equal(calls, 1)
})

test("cancelling a queued retry stops the second request", async () => {
  const controller = new AbortController()
  let calls = 0
  const client = createReader({
    online: () => true,
    fetcher: async () => {
      calls++
      return limited("requests_per_second", { "Retry-After": "1" })
    },
  })
  const pending = client.forSignal(controller.signal)(url)
  setTimeout(() => controller.abort(), 30)
  await assert.rejects(pending, { name: "AbortError" })
  assert.equal(calls, 1)
})

test("Chinese names and schools avoid a redundant request while ambiguous input stays combined", async () => {
  const paths = []
  const read = async (url) => {
    const { pathname } = new URL(url)
    paths.push(pathname)
    const author = pathname === "/authors"
    return {
      results: [
        {
          id: "https://openalex.org/" + (author ? "A1" : "I2"),
          display_name: author ? "Yinceshi Pin" : "Tsinghua University",
          works_count: 1,
        },
      ],
    }
  }
  for (const q of ["拼音测试", "清华大学", "Example"]) await candidates(0, q, read, authorTerm(q, 0))
  assert.deepEqual(paths, ["/authors", "/institutions", "/authors", "/institutions"])
})
