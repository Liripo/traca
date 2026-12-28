import { asHit, lookup, search, shortId } from "../skills/traca/scripts/alex.ts"
import { orcidId } from "./analysis.mjs"
import { authorAffiliations } from "./institutions.mjs"

// Keep ambiguous queries combined. A transliterated name or an explicit
// organization can avoid the second search when the first finds a match.
export function isOrganization(query) {
  return (
    /(大学|学院|公司|研究所|研究院|集团|科学院|医院|\b(university|college|institute|corporation|laborator(?:y|ies))\b)/i.test(
      query,
    ) || /^(微软|谷歌|英伟达|华为|腾讯|麻省理工|Microsoft|Google|NVIDIA|Huawei|Tencent)$/i.test(query)
  )
}

// Resolve the institution before limiting the author list. Filtering a
// short list of common names on the client would miss less prolific authors.
export async function scopedCandidates(scope, read) {
  let filter
  if (scope.organization) {
    filter = "affiliations.institution.ror:" + scope.organization.id
  } else {
    const results = await search(5, scope.affiliation, read)
    const exact = results.filter(
      (h) => h.entity.display_name?.toLowerCase() === scope.affiliation.toLowerCase(),
    )
    const ids = (exact.length ? exact : results)
      .map((h) => shortId(h.entity))
      .filter((id) => /^I\d+$/.test(id))
    if (!ids.length) return { hits: [] }
    filter = "affiliations.institution.id:" + ids.join("|")
  }
  return authorCandidates(scope.term, read, filter, scope)
}

export const authorPageSize = 100

export function sameName(left, right) {
  const normalize = (value) => value?.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase()
  return !!left && !!right && normalize(left) === normalize(right)
}

// Reuse the resolved institution filter across pages, including raw searches.
export async function authorCandidates(term, read, filter, scope, page = 1) {
  const params = new URLSearchParams({
    search: term,
    ...(filter ? { filter } : {}),
    ...(page > 1 ? { page: String(page) } : {}),
    per_page: String(authorPageSize),
    select: "id,display_name,works_count,orcid,affiliations,last_known_institutions,topics",
  })
  const { results, meta } = await read("https://api.openalex.org/authors?" + params)
  const exact = (a) => sameName(a.display_name, term)
  const hits = [...results]
    .sort((a, b) => Number(exact(b)) - Number(exact(a)))
    .map((author) => {
      const affiliation = scope?.affiliation || authorAffiliations(author)[0]?.name
      const hit = asHit(
        author,
        [
          affiliation,
          author.topics?.[0]?.display_name,
          author.works_count != null && author.works_count + " 篇作品",
          author.orcid ? "ORCID " + author.orcid.split("/").pop() : shortId(author),
        ]
          .filter(Boolean)
          .join(" · "),
      )
      if (scope) {
        hit.affiliation = scope.affiliation
        if (scope.input !== term && exact(author)) hit.localName = scope.input
      }
      return hit
    })
  // OpenAlex basic paging covers up to 10,000 records.
  const moreAuthors =
    hits.length && page * authorPageSize < Math.min(meta?.count, 10000)
      ? { page: page + 1, filter, total: meta.count }
      : null
  return { hits, moreAuthors }
}

export async function candidates(mode, query, read, term = query) {
  const id = mode === 0 && orcidId(query)
  if (id) {
    const author = await read("https://api.openalex.org/authors/https://orcid.org/" + id)
    if (orcidId(author.orcid) !== id) return []
    return [
      asHit(author, [authorAffiliations(author)[0]?.name, "ORCID " + id].filter(Boolean).join(" · ")),
    ]
  }
  const organization = isOrganization(query)
  if (mode === 0 && (organization || term !== query) && !/^(https?:|doi:|10\.\d+\/)/i.test(query)) {
    const first = await search(organization ? 5 : 0, organization ? query : term, read)
    if (first.length) return first
    return search(organization ? 0 : 5, organization ? term : query, read)
  }
  return lookup(mode, query, read, term)
}

export class RateLimit extends Error {
  constructor(until, daily, service) {
    super(service + " HTTP 429")
    this.service = service
    this.until = until
    this.daily = daily
  }
}

export class ServiceError extends Error {
  constructor(service, status) {
    super(service + " 请求失败 · " + status)
    this.service = service
    this.status = status
  }
}

export function canSwitchSource(error) {
  if (error?.name === "TimeoutError") return true
  if (error?.service !== "OpenAlex") return false
  return (
    error instanceof RateLimit ||
    (error instanceof ServiceError && ([0, 401, 403, 408].includes(error.status) || error.status >= 500))
  )
}

function secondsOrDate(value) {
  if (!value) return 0
  const seconds = Number(value)
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now()
  return Number.isFinite(ms) && ms > 0 ? ms : 0
}

async function limitDetails(response) {
  const body = await response.json().catch(() => ({}))
  const daily = body?.reason === "daily_budget" || response.headers.get("X-RateLimit-Remaining") === "0"
  const retry = secondsOrDate(response.headers.get("Retry-After"))
  const reset = daily ? secondsOrDate(response.headers.get("X-RateLimit-Reset")) : 0
  // X-RateLimit-Reset describes daily allowance, not a burst cooldown.
  const wait = retry || reset || (daily ? 60000 : body?.reason === "requests_per_second" ? 1000 : 5000)
  return { wait, daily, canRetry: !daily && wait <= 2500 }
}

function pause(ms, signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort)
      resolve()
    }, ms)
    function abort() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener("abort", abort, { once: true })
  })
}

// The first search and the settings UI share one status check. Only the
// host reads stored keys. Anonymous queries still work without its RPC.
export function createOpenAlexReader(rpc, { online, fetcher = fetch } = {}) {
  let status
  async function call(method, payload, signal = AbortSignal.timeout(8000)) {
    if (!rpc?.call) throw Error("OpenAlex unavailable")
    const result = await rpc.call("/traca", method, payload, signal)
    signal.throwIfAborted()
    if (!result.ok) {
      // Before persistent keys, the classification-only host rejected unknown methods.
      const legacy =
        result.error?.code === "forbidden" &&
        result.error.message === "Traca classification unavailable"
      throw Error("OpenAlex unavailable", { cause: legacy ? "restart" : result.error?.code })
    }
    return result.value
  }
  function keyStatus() {
    status ??= call("keyStatus", {}).then(
      (saved) => (saved ? "saved" : "empty"),
      (error) => {
        if (error?.cause === "restart" || /\/traca\/keyStatus: HTTP 404\b/.test(error?.message))
          return "restart"
        if (error?.cause === "forbidden") return "forbidden"
        return "unavailable"
      },
    )
    return status
  }
  const reader = createReader({
    online,
    async fetcher(url, options) {
      const state = await keyStatus()
      options.signal.throwIfAborted()
      if (state !== "saved") return fetcher(url, options)
      const result = await call("openalex", { url }, options.signal)
      return {
        status: result.status,
        ok: result.status >= 200 && result.status < 300,
        headers: new Headers(result.headers),
        json: async () => result.data,
      }
    },
  })
  return {
    ...reader,
    keyStatus,
    reloadKey() {
      status = null
      reader.reset()
      return keyStatus()
    },
    async setApiKey(value) {
      const key = value.trim()
      const saved = key ? await call("saveKey", { key }) : await call("removeKey", {})
      status = Promise.resolve(saved ? "saved" : "empty")
      reader.reset()
      return status
    },
  }
}

// Coalesce duplicate URLs only within one operation. Each new search gets a
// new signal, so refresh and eviction cannot fall back to an older response.
export function createReader({
  online = () => navigator.onLine,
  fetcher = fetch,
  service = "OpenAlex",
} = {}) {
  let responses = new WeakMap()
  function clear() {
    responses = new WeakMap()
  }
  // Crossref's public search pool allows one list request per second.
  // Leave a small margin for timer drift and keep the queue serial.
  const interval = service === "Crossref" ? 1050 : service === "ROR" ? 1200 : 200
  let queue = Promise.resolve()
  let cooldown
  let budgetLimit
  let nextStart = 0
  function check(signal) {
    signal.throwIfAborted()
    if (!online()) {
      clear()
      throw new Error("Offline")
    }
  }
  async function read(url, signal) {
    check(signal)
    if (!responses.has(signal)) responses.set(signal, new Map())
    const batch = responses.get(signal)
    if (batch.has(url)) return batch.get(url)
    // A single record by ID has no daily cost. Burst limits still cover
    // every endpoint, including lookups by ORCID and DOI.
    const single =
      service === "OpenAlex" &&
      /^https:\/\/api\.openalex\.org\/(authors|institutions|topics|works)\/[^?]/.test(url)
    for (let attempt = 0; ; attempt++) {
      if (cooldown?.until > Date.now()) throw cooldown
      if (!single && budgetLimit?.until > Date.now()) throw budgetLimit
      if (nextStart > Date.now()) await pause(nextStart - Date.now(), signal)
      check(signal)
      nextStart = Date.now() + interval
      let response
      try {
        response = await fetcher(url, {
          signal,
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
        })
      } catch (err) {
        check(signal)
        if (err?.name === "AbortError") throw err
        throw new ServiceError(service, 0)
      }
      check(signal)
      if (response.status === 429) {
        const { wait, daily, canRetry } = await limitDetails(response)
        check(signal)
        const limit = new RateLimit(Date.now() + wait, daily, service)
        if (daily && !single && service === "OpenAlex") {
          budgetLimit = limit
          throw limit
        }
        cooldown = limit
        if (service !== "OpenAlex" || attempt || !canRetry) throw cooldown
        await pause(wait + 50, signal)
        continue
      }
      if (response.status === 404) throw Error("未找到对应的 " + service + " 记录")
      if (!response.ok) throw new ServiceError(service, response.status)
      const data = await response.json()
      check(signal)
      batch.set(url, data)
      return data
    }
  }
  return {
    clear,
    reset() {
      cooldown = null
      budgetLimit = null
      clear()
    },
    forSignal: (signal) => (url) => {
      const result = queue.then(() => read(url, signal))
      queue = result.catch(() => {})
      return result
    },
  }
}
