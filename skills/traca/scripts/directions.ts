import type { Work } from "./alex.ts"

export type DirectionGroup = {
  name: string
  origin: "source" | "title" | "unclassified"
  works: Work[]
}

export function sourceTopic(work: Work) {
  return (
    work.primary_topic?.display_name?.trim() ||
    work.topics?.find((topic) => topic?.display_name?.trim())?.display_name.trim()
  )
}

// A single title alone cannot establish a cluster.
export function direction(work: Work, sample?: ReturnType<typeof analyzeDirections>) {
  return sample?.byPaper.get(work)?.name ?? sourceTopic(work) ?? "未分类"
}

// Grammar and generic publication vocabulary only. Labels always come from
// source metadata or a repeated phrase in the current sample.
const boundaries = new Set(
  "a an and are as associated at be based between by for from how in into is its of on or the their this through to toward towards using via was we what when where which with without".split(
    " ",
  ),
)
const generic = new Set(
  "analysis approach application assessment case comparison data design different effect evaluation evidence first framework general impact improvement introduction large method model multiple new novel prediction recent research result review role single small study survey system technique theory".split(
    " ",
  ),
)

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
function term(word: string) {
  const lower = word.toLowerCase()
  if (/^[a-z]{3,}ies$/.test(lower)) return lower.slice(0, -3) + "y"
  if (/^[a-z]{3,}[^siu]s$/.test(lower)) return lower.slice(0, -1)
  return lower
}

// Keep the spelling from a title for display. Treat dashes and spaces alike
// for matching. Chinese titles need no spaces or external tokenizer.
function phrases(title: string) {
  const terms = new Map<string, { label: string; width: number }>()
  for (const part of title.split(/(\p{Script=Han}+)/u)) {
    if (/^\p{Script=Han}/u.test(part)) {
      for (const chunk of part.split(/基于|通过|研究|分析|应用|方法|进展|一种|[的与和及在]/)) {
        for (let i = 0; i < chunk.length; i++) {
          for (let n = 2; n <= 8 && i + n <= chunk.length; n++) {
            const label = chunk.slice(i, i + n)
            terms.set(label, { label, width: n / 2 })
          }
        }
      }
      continue
    }
    for (const chunk of part.split(/[^\p{L}\p{M}\p{N}\s\p{Pd}]+/u)) {
      const words = [...chunk.matchAll(/[\p{L}\p{M}\p{N}]+/gu)]
      const keys = words.map((w) => term(w[0]))
      for (let i = 0; i < words.length; i++) {
        for (let j = i; j < Math.min(words.length, i + 4); j++) {
          if (boundaries.has(keys[j])) break
          const key = keys.slice(i, j + 1).join(" ")
          const label = chunk.slice(words[i].index, words[j].index + words[j][0].length)
          if (!/\p{L}/u.test(key) || key.length > 60) continue
          if (keys.slice(i, j + 1).every((k) => generic.has(k))) continue
          if (i === j && key.length < 4 && !/^\p{Lu}{2,}$/u.test(label)) continue
          terms.set(key, { label, width: j - i + 1 })
        }
      }
    }
  }
  return terms
}

// Greedy phrase clustering. Each phrase proposes a cluster of titles. Prefer
// broad support and specific multi-word phrases, discounting ubiquitous terms
// by inverse document frequency. Remove assigned titles before scoring again.
function titleClusters(works: Work[]) {
  const titles = new Map<string, Work[]>()
  for (const work of works) {
    const title = (work.display_name || "").normalize("NFKC").trim().replace(/\s+/g, " ")
    const key = title.toLowerCase()
    if (!titles.has(key)) titles.set(key, [])
    titles.get(key)!.push(work)
  }
  const candidates = new Map<string, { width: number; labels: Map<string, string> }>()
  for (const [id, records] of titles) {
    if (!id) continue
    // A title repeated under multiple DOIs contributes just one vote.
    const title = records
      .map((r) => r.display_name)
      .sort()[0]
      .normalize("NFKC")
      .replace(/\s+/g, " ")
    for (const [key, { label, width }] of phrases(title.slice(0, 512))) {
      if (!candidates.has(key)) candidates.set(key, { width, labels: new Map() })
      candidates.get(key)!.labels.set(id, label)
    }
  }
  const pool = [...candidates]
    .filter(([, c]) => c.labels.size >= 2)
    .sort(([a], [b]) => compare(a, b))
    .map(([, { labels, width }]) => {
      const idf = 1 + Math.log((1 + titles.size) / (1 + labels.size))
      // Coincidental single-word overlaps become common in larger samples.
      const singleWord = width === 1 && ![...labels.values()].every((s) => /^\p{Lu}{2,}$/u.test(s))
      const min = singleWord ? Math.max(2, Math.ceil(titles.size * 0.05)) : 2
      return { labels, min, weight: (1 + Math.log2(width)) * idf }
    })
  const clusters = []
  while (titles.size >= 2) {
    let best = 0
    let members: string[] = []
    let name = ""
    for (const { labels, weight, min } of pool) {
      const ids = [...labels.keys()].filter((id) => titles.has(id))
      if (ids.length < min) continue
      const score = Math.sqrt(ids.length - 1) * weight
      if (score <= best) continue
      best = score
      members = ids
      name = ids.map((id) => labels.get(id)!).sort()[0]
    }
    if (!members.length) break
    clusters.push({ name, works: members.flatMap((id) => titles.get(id)!) })
    for (const id of members) titles.delete(id)
  }
  return { clusters, remaining: [...titles.values()].flat() }
}

export function groupByDirection(papers: Work[], unclassified = "未分类") {
  const assigned = new Map<string, Work[]>()
  const missing = []
  for (const work of papers) {
    const topic = sourceTopic(work)
    if (!topic) missing.push(work)
    else {
      if (!assigned.has(topic)) assigned.set(topic, [])
      assigned.get(topic)!.push(work)
    }
  }
  const groups: DirectionGroup[] = [...assigned].map(([name, works]) => ({
    name,
    works,
    origin: "source",
  }))
  const { clusters, remaining } = titleClusters(missing)
  const used = new Set(assigned.keys())
  function add(label: string, origin: DirectionGroup["origin"], works: Work[]) {
    let name = label
    for (let n = 2; used.has(name); n++) name = label + " (" + n + ")"
    used.add(name)
    groups.push({ name, origin, works })
  }
  for (const { name, works } of clusters) add(name, "title", works)
  groups.sort((a, b) => b.works.length - a.works.length || compare(a.name, b.name))
  if (remaining.length) add(unclassified, "unclassified", remaining)
  return groups
}

// Keep the full-sample assignments when a view filters to one year or paper.
export function analyzeDirections(papers: Work[], unclassified?: string) {
  const groups = groupByDirection(papers, unclassified)
  const byPaper = new Map<Work, DirectionGroup>()
  for (const group of groups) for (const work of group.works) byPaper.set(work, group)
  const count = groups.filter((g) => g.origin !== "unclassified").length
  return { groups, byPaper, count }
}
