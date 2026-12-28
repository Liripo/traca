import { queryTerm, shortId } from "../skills/traca/scripts/alex.ts"
import { authorScope, authorTerm, orcidId } from "./analysis.mjs"
import { affiliationMatches, rorId } from "./institutions.mjs"
import { isOrganization } from "./openalex.mjs"

const fields = "DOI,title,author,published,is-referenced-by-count,subject,container-title"
const endpoint = "https://api.crossref.org/works"
const normalize = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}\s]/gu, "")
    .trim()
    .replace(/\s+/g, " ")
const doiPattern = /^10\.\d{4,9}\/\S+$/i

export function alternateQuery(mode, input) {
  if (/^(?:https?:\/\/openalex\.org\/)?[AIWT]\d+$/i.test(input)) return null
  const orcid = mode === 0 && orcidId(input)
  if (orcid) return { kind: "author", term: orcid, input, mode, orcid }
  const doi = input.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "")
  if (doiPattern.test(doi)) return { kind: "doi", term: doi, input, mode }
  const scoped = mode === 0 && authorScope(input)
  if (scoped)
    return {
      kind: "author",
      term: scoped.term,
      affiliation: scoped.affiliation,
      input: scoped.name,
      mode,
    }
  const kind =
    mode === 1 ? "paper" : mode === 2 ? "topic" : isOrganization(input) ? "affiliation" : "author"
  const term = queryTerm(kind === "author" ? authorTerm(input, mode) : input)
  return { kind, term, input, mode }
}

export function refineAuthor(page, filter) {
  const orcid = orcidId(filter)
  if (orcid) return alternateQuery(0, orcid)
  const affiliation = filter.trim()
  if (!affiliation || !page.review) return null
  return { kind: "author", mode: 0, input: page.query, term: page.term, affiliation }
}
export function alternateHit(hit) {
  const { entity } = hit
  const term = entity.display_name
  const kind = entity.kind || { A: "author", I: "affiliation", T: "topic" }[shortId(entity)[0]]
  if (!kind || !term) return null
  const spec = { kind, term, input: hit.localName || term, mode: kind === "topic" ? 2 : 0 }
  const orcid = kind === "author" && orcidId(entity.orcid)
  if (orcid) {
    spec.orcid = orcid
    if (hit.affiliation) spec.preferred = hit.affiliation
  }
  return spec
}

// A name without an ORCID is a byline label, not a resolved researcher.
function entity(kind, name, type) {
  return {
    id: "crossref:" + kind + ":" + encodeURIComponent(normalize(name)),
    display_name: name,
    source: "crossref",
    kind,
    type,
  }
}
function institution(item) {
  const name = item.name?.trim()
  if (!name) return null
  const type =
    /\b(university|univ\.?|college|universit[eéä]t?|school|polytechnic)\b|大学|学院/i.test(name)
      ? "education"
      : /\b(inc|ltd|llc|corp|corporation|gmbh|company|microsoft|google|nvidia|tencent|huawei)\b|公司/i.test(
            name,
          )
        ? "company"
        : undefined
  const org = entity("affiliation", name, type)
  const ror = Array.isArray(item.id)
    ? item.id.map((entry) => rorId(entry?.id)).find(Boolean)
    : rorId(item.id)
  if (ror) {
    org.ror = ror
    org.id = "crossref:ror:" + ror
  }
  return org
}
function toWork(item) {
  const title = item.title?.[0]
    ?.replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!title || !doiPattern.test(item.DOI)) return null
  const subjects = Array.isArray(item.subject) ? item.subject : [item.subject]
  const subject = subjects.find((s) => typeof s === "string" && s.trim())
  const doi = "https://doi.org/" + item.DOI
  const date = item.published?.["date-parts"]?.[0] || []
  const authorships = []
  for (const a of item.author || []) {
    const name = [a.given, a.family].filter(Boolean).join(" ").trim() || a.name
    if (!name) continue
    const author = entity("author", name)
    const orcid = orcidId(a.ORCID)
    if (orcid) {
      author.orcid = orcid
      author.id = "crossref:orcid:" + orcid
    }
    const institutions = (a.affiliation || []).map(institution).filter(Boolean)
    authorships.push({ author, institutions })
  }
  return {
    id: doi,
    doi,
    display_name: title,
    source: "crossref",
    publication_year: date[0] || null,
    publication_date: date.map((n) => String(n).padStart(2, "0")).join("-"),
    cited_by_count: item["is-referenced-by-count"] || 0,
    authorships,
    primary_topic: subject ? { display_name: subject.trim() } : undefined,
    venue: item["container-title"]?.[0],
  }
}

// Keep given/family order and inspect every byline. Even a single paper
// can list two different authors with the same name.
function reviewAuthors(spec, papers, previous = []) {
  const spelling = normalize(spec.term)
  const identified = new Map()
  const pending = []
  let matched = 0
  for (const paper of papers) {
    // The API can return a paper when the query name and affiliation
    // occur on different bylines. Check that both belong to this author.
    const matches = paper.authorships.filter(
      ({ author, institutions }) =>
        normalize(author.display_name) === spelling &&
        (!spec.affiliation || institutions.some((org) => affiliationMatches(org, spec))),
    )
    if (!matches.length) continue
    matched++
    const seen = new Map()
    for (const { author, institutions } of matches) {
      const group = seen.get(author.id) ||
        identified.get(author.orcid) || {
          author,
          papers: [],
          institutions: new Set(),
          coauthors: new Set(),
        }
      for (const org of institutions) group.institutions.add(org.display_name)
      if (seen.has(author.id)) continue
      seen.set(author.id, group)
      if (author.orcid) identified.set(author.orcid, group)
      else pending.push(group)
      group.papers.push(paper)
      group.ambiguous ||= matches.length > 1
      for (const entry of paper.authorships) {
        if (normalize(entry.author.display_name) !== spelling)
          group.coauthors.add(entry.author.display_name)
      }
    }
  }
  if (!identified.size && !pending.length) return null
  // Keep existing rows in place while the unfiltered results arrive.
  const rank = new Map(previous.map((row, i) => [row.author.orcid, i]))
  const groups = [...identified.values()].sort(
    (a, b) =>
      (rank.get(a.author.orcid) ?? rank.size) - (rank.get(b.author.orcid) ?? rank.size) ||
      b.papers.length - a.papers.length ||
      b.institutions.size - a.institutions.size,
  )
  return {
    source: "crossref",
    query: spec.input,
    term: spec.term,
    affiliation: spec.affiliation,
    mode: spec.mode,
    review: { groups, pending, matched, sample: papers.length, spec },
  }
}

function profile(spec, center, papers, manual = false) {
  const localName = spec.input !== spec.term && !orcidId(spec.input) ? spec.input : undefined
  const hit = { entity: center, detail: "Crossref", localName }
  // Show a byline affiliation from this author's records only. This is not
  // an assertion about their current employment.
  if (center.orcid) {
    const counts = new Map()
    for (const paper of papers) {
      const byline = paper.authorships.find((entry) => entry.author.id === center.id)
      for (const org of byline.institutions) {
        counts.set(org.display_name, (counts.get(org.display_name) || 0) + 1)
      }
    }
    hit.bylineNames = [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name)
    const preferred =
      spec.preferred &&
      hit.bylineNames.some((name) =>
        affiliationMatches({ display_name: name }, { affiliation: spec.preferred }),
      )
    hit.affiliation = preferred ? spec.preferred : hit.bylineNames[0]
  }
  return { hit, source: "crossref", papers, manual, total: papers.length, recent: false }
}

export function selectedProfile(page, selected) {
  const papers = page.review.pending
    .map((row) => row.papers[0])
    .filter((work) => selected.has(work.id))
  if (!papers.length) return null
  return profile({ term: page.term, input: page.query }, entity("author", page.term), papers, true)
}

async function readWorks(url, read, { previous = [], orcid } = {}) {
  const { message } = await read(url)
  const seen = new Set(previous.map((work) => work.doi.toLowerCase()))
  const papers = [...previous]
  let center
  for (const item of message.items) {
    const work = toWork(item)
    if (!work || seen.has(work.doi.toLowerCase())) continue
    if (orcid) {
      const match = work.authorships.find(({ author }) => author.orcid === orcid)
      if (!match) continue
      center ??= match.author
    }
    seen.add(work.doi.toLowerCase())
    papers.push(work)
  }
  return { papers, center }
}

export async function supplementAuthors({ spec, url, papers, groups }, read) {
  const result = await readWorks(url, read, { previous: papers })
  return reviewAuthors(spec, result.papers, groups)
}

export async function crossref(spec, read) {
  const { kind, term, input, mode } = spec
  if (kind === "doi") {
    const result = await read(endpoint + "/" + encodeURIComponent(term))
    const paper = toWork(result.message)
    if (!paper) throw Error("未找到对应的 Crossref 记录")
    return { paper, source: "crossref" }
  }
  const orcid = kind === "author" && orcidId(spec.orcid)
  const field = kind === "topic" || kind === "paper" ? "title" : kind
  const params = new URLSearchParams({
    ...(orcid ? { filter: "orcid:" + orcid } : { ["query." + field]: term }),
    ...(kind === "author" && !orcid && spec.affiliation
      ? { "query.affiliation": spec.affiliation }
      : {}),
    rows: kind === "paper" ? "20" : "100",
    select: fields,
  })
  const url = endpoint + "?" + params
  if (kind === "author" && !orcid) {
    // has-orcid applies to the whole work. Only the matching byline can
    // identify a candidate, and an unfiltered search can still add authors.
    params.set("filter", "has-orcid:true")
    const { papers } = await readWorks(endpoint + "?" + params, read)
    const first = reviewAuthors(spec, papers)
    const supplement = { spec, url, papers, groups: first?.review.groups }
    if (supplement.groups?.length) return { ...first, supplement }
    try {
      const result = await supplementAuthors(supplement, read)
      if (result) return result
    } catch (error) {
      if (!first || error.name === "AbortError" || error.message === "Offline") throw error
      return { ...first, partialAuthors: true }
    }
    return { hits: [], source: "crossref", term, query: input, mode, affiliation: spec.affiliation }
  }
  const { papers, center } = await readWorks(url, read, { orcid })
  if (kind !== "paper" && papers.length) {
    return profile(spec, center || entity(kind, term), papers)
  }
  const hits =
    kind === "paper"
      ? papers.map((paper) => ({
          entity: paper,
          paper,
          detail: [paper.publication_year, paper.venue, paper.authorships[0]?.author.display_name]
            .filter(Boolean)
            .join(" · "),
        }))
      : []
  return { hits, source: "crossref", term, query: input, mode, affiliation: spec.affiliation }
}
