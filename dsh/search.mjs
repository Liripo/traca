import { publications, queryTerm, search, shortId } from "../skills/traca/scripts/alex.ts"
import { authorScope, authorTerm, orcidId } from "./analysis.mjs"
import { alternateQuery, crossref } from "./crossref.mjs"
import { resolveInstitution } from "./institutions.mjs"
import {
  authorCandidates,
  authorPageSize,
  candidates,
  isOrganization,
  sameName,
  scopedCandidates,
} from "./openalex.mjs"

export const initialSearch = { query: "", kind: "auto", affiliation: "" }
const endpoints = { author: 0, institution: 5, paper: 1, topic: 4 }
export const searchKinds = ["auto", ...Object.keys(endpoints)]
const historyKey = "traca.searches.v1"

function historyEntry(item) {
  if (typeof item?.query !== "string" || !searchKinds.includes(item.kind)) return null
  const query = item.query.trim().slice(0, 500)
  const affiliation = typeof item.affiliation === "string" ? item.affiliation.trim().slice(0, 200) : ""
  return query ? { query, kind: item.kind, affiliation } : null
}

export function searchKey({ query, kind = "auto", affiliation = "" }) {
  return JSON.stringify([query.trim(), kind, affiliation.trim()]).toLowerCase()
}

// Ignore earlier author caches that did not store pagination information.
export function searchLookup(form, plan) {
  const authors = plan.scope || plan.kinds?.includes("author")
  return { key: searchKey(form), variant: authors ? "authors:paged:" + authorPageSize : "" }
}

export function recentSearches(history, value) {
  const item = historyEntry(value)
  if (!item) return history
  const key = searchKey(item)
  return [item, ...history.filter((v) => searchKey(v) !== key)].slice(0, 30)
}

export function loadHistory() {
  try {
    const data = JSON.parse(window.localStorage.getItem(historyKey))
    return Array.isArray(data) ? data.slice(0, 30).map(historyEntry).filter(Boolean) : []
  } catch {
    return []
  }
}

export function saveHistory(history) {
  try {
    if (history.length) window.localStorage.setItem(historyKey, JSON.stringify(history))
    else window.localStorage.removeItem(historyKey)
  } catch {
    // Restricted webviews still keep the current panel's in-memory history.
  }
}
const likelyName = /^\p{Lu}[\p{L}.'-]*(?:\s+\p{Lu}[\p{L}.'-]*){0,3}$/u

export function resultKind(hit) {
  if (hit.paper) return "paper"
  return { A: "author", I: "institution", T: "topic" }[shortId(hit.entity)[0]]
}

export function namesakes(page) {
  const name = page.scope?.term || page.term
  return page.hits.filter(
    (hit) => resultKind(hit) === "author" && sameName(hit.entity.display_name, name),
  )
}

// Keep a matching affiliation or topic visible even if it would normally
// fall beyond the short summary on a candidate row.
export function filterCandidates(hits, query) {
  const term = query.trim().toLowerCase()
  const translated = queryTerm(query).toLowerCase()
  const matches = (text) => {
    const value = text?.toLowerCase()
    return value?.includes(term) || value?.includes(translated)
  }
  return hits.flatMap((hit) => {
    const { entity, detail } = hit
    const affiliations = [
      ...(entity.last_known_institutions || []).map((org) => org?.display_name),
      ...(entity.affiliations || []).map((a) => a.institution?.display_name),
    ]
    const topics = (entity.topics || []).map((topic) => topic?.display_name)
    if (term && ![entity.display_name, detail, entity.orcid, ...affiliations, ...topics].some(matches))
      return []
    function summary(values, limit) {
      return [...new Set(values)]
        .filter((text) => text && !detail.includes(text))
        .sort((a, b) => Number(matches(b)) - Number(matches(a)))
        .slice(0, limit)
    }
    const evidence = [...summary(affiliations, 2), ...summary(topics, 3)].join(" · ")
    return [{ hit, evidence }]
  })
}

function inferKinds(q, translated, name) {
  if (isOrganization(q)) return ["institution"]
  if (translated !== q) return ["topic", "paper"]
  if (name !== q) return ["author"]
  if (q.split(/\s+/).length >= 5 || /\p{Script=Han}{8}/u.test(q)) return ["paper", "topic"]
  return likelyName.test(q)
    ? ["author", "institution", "topic", "paper"]
    : ["topic", "paper", "author", "institution"]
}

function nameAndAffiliation(q, kind, affiliation) {
  if (kind !== "auto" && kind !== "author") return
  const scope = authorScope(q)
  if (!scope && !affiliation) return
  const input = scope?.name || q
  return {
    kind: "author",
    mode: 0,
    input,
    term: scope?.term || authorTerm(input, 0),
    affiliation: affiliation || scope.affiliation,
  }
}

// Keep identifiers and scoped names out of broad text searches. An explicit
// selection limits both the OpenAlex requests and the optional Crossref search.
export function planSearch({ query, kind = "auto", affiliation = "" }) {
  const q = query.trim()
  const id = q.match(/^(?:https?:\/\/openalex\.org\/)?([AIWT]\d+)\/?$/i)
  const doi = /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{4,9}\/\S+$/i.test(q)
  if (id || doi || orcidId(q)) {
    return { query: q, term: q, identifier: id?.[1] || q, alternate: id ? null : alternateQuery(0, q) }
  }

  const scope = nameAndAffiliation(q, kind, affiliation.trim())
  if (scope) return { query: q, term: scope.term + " · " + scope.affiliation, scope, alternate: scope }

  const translated = queryTerm(q)
  const name = kind === "auto" || kind === "author" ? authorTerm(q, 0) : q
  const kinds = kind === "auto" ? inferKinds(q, translated, name) : [kind]
  const first = kinds[0]
  const term = first === "author" ? name : translated
  const alternate =
    first === "institution" || first === "author"
      ? { kind: first === "institution" ? "affiliation" : "author", mode: 0, input: q, term }
      : alternateQuery(first === "paper" ? 1 : 2, q)
  return { query: q, term, kinds, alternate, auto: kind === "auto" }
}

async function searchKind(kind, term, read) {
  if (kind === "author") return authorCandidates(term, read)
  return { hits: await search(endpoints[kind], term, read) }
}

async function combinedSearch(kinds, term, read) {
  const results = await Promise.allSettled(kinds.map((kind) => searchKind(kind, term, read)))
  const failures = results.filter((r) => r.status === "rejected")
  const aborted = failures.find(({ reason }) => reason?.name === "AbortError")
  if (aborted) throw aborted.reason
  const ranked = results.flatMap((result) =>
    result.status === "rejected"
      ? []
      : result.value.hits.map((hit, rank) => ({
          hit,
          rank: sameName(hit.entity.display_name, term) ? -1 : rank,
        })),
  )
  if (failures.length && !ranked.length) throw failures[0].reason
  // Interleave by rank so a long list of names cannot bury a matching title.
  const hits = ranked
    .sort((a, b) => a.rank - b.rank)
    .map(({ hit }) => (failures.length ? { ...hit, partial: true } : hit))
  const authors = results[kinds.indexOf("author")]
  return { hits, moreAuthors: authors?.value?.moreAuthors }
}

function labelAuthors(hits, term, query) {
  if (term === query) return
  for (const hit of hits) {
    if (sameName(hit.entity.display_name, term)) hit.localName = query
  }
}

export async function loadMoreAuthors(page, read) {
  const { filter, page: number } = page.moreAuthors
  const term = page.scope?.term || page.term
  const next = await authorCandidates(term, read, filter, page.scope, number)
  if (!page.scope) labelAuthors(next.hits, term, page.query)
  const seen = new Set(page.hits.map((hit) => hit.entity.id))
  const hits = [...page.hits]
  for (const hit of next.hits) {
    if (seen.has(hit.entity.id)) continue
    seen.add(hit.entity.id)
    if (page.hits[0]?.partial) hit.partial = true
    hits.push(hit)
  }
  // Stable sort retains the original order of papers and other mixed results.
  const exact = (hit) => Number(sameName(hit.entity.display_name, term))
  hits.sort((a, b) => exact(b) - exact(a))
  return { hits, moreAuthors: next.moreAuthors }
}

// Offer a user-initiated search for submissions outside the two main indexes.
export function openReviewLink(page) {
  if (page.hits.length || !page.form || page.scope) return
  const plan = planSearch(page.form)
  if (!plan.kinds?.includes("paper")) return
  return "https://openreview.net/search?" + new URLSearchParams({ term: page.term, source: "forum" })
}

export async function searchPage(plan, read) {
  const { query, term, identifier, scope, kinds } = plan
  if (identifier) return { query, term, hits: await candidates(0, identifier, read) }
  if (scope) return { query, term, scope, ...(await scopedCandidates(scope, read)) }
  if (kinds.length > 1) return { query, term, ...(await combinedSearch(kinds, term, read)) }

  const result = await searchKind(kinds[0], term, read)
  if (!result.hits.length && plan.auto) {
    // A short Chinese keyword can look like a name. Retry the original text.
    return { query, term: query, ...(await combinedSearch(["topic", "paper"], query, read)) }
  }
  if (kinds[0] === "author") labelAuthors(result.hits, term, query)
  return { query, term, ...result }
}

// Describe the original request separately from page state. A refresh always
// uses the displayed query, even after the user has edited the search box.
export async function requestPage({ plan, hit, recent, crossrefSpec }, read, readOrg) {
  const spec = crossrefSpec || plan?.scope
  if (spec?.affiliation) {
    const scope = await resolveInstitution(spec, readOrg)
    if (scope.choices) return { ...scope, viaCrossref: !!crossrefSpec }
    if (crossrefSpec) return crossref(scope, read)
    return searchPage({ ...plan, scope, term: scope.term + " · " + scope.affiliation }, read)
  }
  if (crossrefSpec) return crossref(crossrefSpec, read)
  if (hit) return { hit, ...(await publications(hit, read, recent)) }
  return searchPage(plan, read)
}
