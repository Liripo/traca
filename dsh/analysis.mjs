import { pinyin } from "pinyin-pro"
import { groupByDirection, queryTerm, shortId } from "../skills/traca/scripts/alex.ts"

// Crossref and OpenAlex expose ORCID as a URL. Accept pasted iDs as well.
// Check the final MOD 11-2 digit before using a value as an identity key.
export function orcidId(value) {
  if (typeof value !== "string") return null
  const match = value
    .trim()
    .match(/^(?:https?:\/\/orcid\.org\/|orcid:\s*)?(\d{4}-?\d{4}-?\d{4}-?\d{3}[0-9X])\/?$/i)
  if (!match) return null
  const digits = match[1].toUpperCase().replaceAll("-", "")
  let total = 0
  for (const digit of digits.slice(0, 15)) total = ((total + Number(digit)) * 2) % 11
  const check = (12 - total) % 11
  return digits[15] === (check === 10 ? "X" : String(check)) ? digits.match(/.{4}/g).join("-") : null
}

export function authorTerm(text, mode) {
  const value = text.trim()
  if (
    mode !== 0 ||
    queryTerm(value) !== value ||
    !/^[\p{Script=Han}]{2,4}$/u.test(value) ||
    /大学|公司|研究|学院|集团|实验|中心|科技|医院|单细胞/.test(value)
  )
    return value
  const parts = pinyin(value, { type: "array", toneType: "none", surname: "head" })
  const split = /^(欧阳|司马|上官|诸葛|皇甫|夏侯|慕容|东方|司徒|令狐)/.test(value) ? 2 : 1
  const capitalize = (s) => s.slice(0, 1).toUpperCase() + s.slice(1)
  return [parts.slice(split), parts.slice(0, split)]
    .map((a) => capitalize(a.join("")))
    .join(" ")
    .trim()
}

// Explicit "name @ institution" works in any language. For a bare space,
// require a likely organization suffix or a separate uppercase acronym.
function institutionToken(word, rest) {
  const looksLikePerson =
    rest.length === 1
      ? /^[\p{Script=Han}]{2,5}$/u.test(rest[0])
      : rest.length <= 4 && rest.every((part) => /^\p{L}[\p{L}\p{M}.'’-]*$/u.test(part))
  if (!looksLikePerson) return false
  if (
    /^[\p{Script=Han}]{1,}(大学|大學|学院|學院|研究院|研究所|公司|集团|集團|医院|醫院|大)$/u.test(word)
  )
    return true
  return (
    /^[A-Z]{2,12}$/.test(word) &&
    (rest.length === 1 ||
      (rest.every((part) => /^\p{Lu}/u.test(part)) && rest.some((part) => /\p{Ll}/u.test(part))))
  )
}

export function authorScope(input) {
  const q = input.trim()
  if (!q || /^(?:https?:|doi:|10\.\d+\/)/i.test(q) || orcidId(q)) return null
  const explicit = q.split(/\s*[@＠]\s*|\s+\+\s+/)
  let name, org
  if (explicit.length === 2) {
    name = explicit[0]
    org = explicit[1]
  } else {
    const parts = q.split(/[\s,，]+/)
    if (parts.length < 2) return null
    if (institutionToken(parts.at(-1), parts.slice(0, -1))) org = parts.pop()
    else if (institutionToken(parts[0], parts.slice(1))) org = parts.shift()
    else return null
    name = parts.join(" ")
  }
  if (!org || !name || orcidId(name)) return null
  return { name, term: authorTerm(name, 0), affiliation: org }
}

export function directionLabel(group, t, work) {
  if (group.origin === "unclassified") return group.name
  if (group.origin === "ai" || group.ai?.has(work)) return t("aiClassify") + " · " + group.name
  const label = t(group.origin === "source" ? "sourceTopic" : "titleCluster")
  return label + (!work && group.ai?.size ? " + AI" : "") + " · " + group.name
}

export function timeline(papers, span, groups = groupByDirection(papers)) {
  const years = papers
    .map((p) => p.publication_year)
    .filter((y) => Number.isInteger(y) && y > 0 && y <= 9999)
  const start = Math.min(...years),
    end = Math.max(...years)
  const length = years.length ? Math.floor((end - start) / span) + 1 : 0
  const columns = Array.from({ length }, (_, i) => {
    const y = start + i * span
    const last = Math.min(y + span - 1, end)
    return { year: y, label: y === last ? String(y) : y + "–" + String(last).slice(-2), papers: [] }
  })
  const rows = groups.map(({ name, works, origin, ai }) => {
    const cells = new Map()
    for (const work of works) {
      const i = Math.floor((work.publication_year - start) / span)
      if (!work.publication_year || !columns[i]) continue
      columns[i].papers.push(work)
      if (!cells.has(i)) cells.set(i, [])
      cells.get(i).push(work)
    }
    return {
      name,
      works,
      origin,
      ai,
      cells,
      first: Math.min(...cells.keys()),
      last: Math.max(...cells.keys()),
    }
  })
  rows.sort(
    (a, b) =>
      Number(a.origin === "unclassified") - Number(b.origin === "unclassified") || a.first - b.first,
  )
  return { columns, rows, undated: years.length !== papers.length }
}

export function sourceLink(work) {
  if (typeof work.doi === "string" && /^https?:\/\/(?:dx\.)?doi\.org\/10\.\d{4,9}\//i.test(work.doi))
    return work.doi
  if (work.source === "crossref")
    return "https://search.crossref.org/?q=" + encodeURIComponent(work.display_name)
  return "https://openalex.org/" + encodeURIComponent(shortId(work))
}

export function citation(work) {
  const names = work.authorships
    .slice(0, 3)
    .map((a) => a.author.display_name)
    .filter(Boolean)
    .join(", ")
  return [
    names + (work.authorships.length > 3 ? " et al." : ""),
    work.display_name,
    work.publication_year,
    sourceLink(work),
  ]
    .filter(Boolean)
    .join(". ")
}
