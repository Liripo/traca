import { pinyin } from "pinyin-pro"
import { groupByDirection, queryTerm, shortId } from "../skills/traca/scripts/alex.ts"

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

export function timeline(papers, span) {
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
  const rows = groupByDirection(papers).map(({ name, works }) => {
    const cells = new Map()
    for (const work of works) {
      const i = Math.floor((work.publication_year - start) / span)
      if (!work.publication_year || !columns[i]) continue
      columns[i].papers.push(work)
      if (!cells.has(i)) cells.set(i, [])
      cells.get(i).push(work)
    }
    return { name, works, cells, first: Math.min(...cells.keys()), last: Math.max(...cells.keys()) }
  })
  rows.sort((a, b) => a.first - b.first)
  return { columns, rows, undated: years.length !== papers.length }
}

export function sourceLink(work) {
  if (typeof work.doi === "string" && /^https?:\/\/(?:dx\.)?doi\.org\/10\.\d{4,9}\//i.test(work.doi))
    return work.doi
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
