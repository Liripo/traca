// Only ordinal ids, titles and labels leave the panel. Membership is always
// resolved against the original sample, never a filtered year or node.
export function classificationScopes(papers, base) {
  const count = { unclassified: 0, title: 0, source: 0 }
  for (const paper of papers) {
    if (paper.display_name?.trim()) count[base.byPaper.get(paper).origin]++
  }
  const options = []
  const missing = count.unclassified + count.title
  if (count.unclassified) options.push(["aiPending", count.unclassified])
  if (count.title) options.push(["aiMissing", missing])
  if (count.source) options.push(["aiAll", missing + count.source])
  return options
}

export function classificationInput(papers, base, scope, language) {
  const selected = []
  for (const [i, work] of papers.entries()) {
    const { origin, name } = base.byPaper.get(work)
    if (origin === "source" && scope !== "aiAll") continue
    if (origin === "title" && scope === "aiPending") continue
    const title = work.display_name?.trim().slice(0, 512)
    if (!title) continue
    const item = { id: i + 1, title }
    if (origin === "source") item.source = name.slice(0, 200)
    if (origin === "title") item.cluster = name.slice(0, 200)
    selected.push(item)
  }
  const directions = base.groups
    .filter((g) => g.origin !== "unclassified")
    .map((g) => g.name.slice(0, 200))
  return { language, papers: selected, directions }
}

const normalize = (value) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")

// Catch obvious language mismatches before preview. Allow notation such as
// Greek letters in otherwise English titles and abbreviations in Chinese text.
function checkLanguage(name, reason, language) {
  const otherLetters = name.replace(/[\p{Script=Latin}\p{Script=Greek}]/gu, "")
  if (!/\p{Script=Latin}/u.test(name) || /\p{L}/u.test(otherLetters)) throw Error("language")
  if (language === "zh" && !/\p{Script=Han}/u.test(reason)) throw Error("language")
  if (language === "en" && !/\p{Script=Latin}/u.test(reason)) throw Error("language")
}

// Keep the original topic as provenance, separate from the English group name.
export function reviewChanges(groups, request, papers, base) {
  const names = new Map(base.groups.map((g) => [normalize(g.name), g.name]))
  const allowed = new Set(request.papers.map((p) => p.id))
  const changes = []
  for (const { name, reason, ids } of groups) {
    const label = normalize(name)
    if (!label || label === "未分类" || label === "unclassified") continue
    checkLanguage(label, reason, request.language)
    const target = names.get(label) ?? name
    names.set(label, target)
    const works = []
    for (const id of ids) {
      if (!allowed.delete(id)) throw Error("invalid")
      const work = papers[id - 1]
      const prior = base.byPaper.get(work)
      if (normalize(prior.name) === label) continue
      works.push(work)
    }
    if (works.length) changes.push({ name: target, reason, works })
  }
  return changes
}

export function withSuggestions(base, changes) {
  if (!changes?.length) return base
  const groups = new Map(base.groups.map((g) => [g.name, { ...g, works: [], ai: new Map() }]))
  const updates = new Map()
  for (const change of changes) {
    for (const work of change.works) updates.set(work, change)
  }
  const byPaper = new Map()
  for (const [work, original] of base.byPaper) {
    const change = updates.get(work)
    const name = change?.name || original.name
    if (!groups.has(name)) groups.set(name, { name, origin: "ai", works: [], ai: new Map() })
    const group = groups.get(name)
    group.works.push(work)
    if (change) {
      const detail = { reason: change.reason }
      if (original.origin === "source") detail.source = original.name
      group.ai.set(work, detail)
    }
    byPaper.set(work, group)
  }
  const rows = [...groups.values()].filter((g) => g.works.length)
  for (const row of rows) if (row.ai.size === row.works.length) row.origin = "ai"
  rows.sort(
    (a, b) =>
      Number(a.origin === "unclassified") - Number(b.origin === "unclassified") ||
      b.works.length - a.works.length,
  )
  return { groups: rows, byPaper, count: rows.filter((g) => g.origin !== "unclassified").length }
}

export async function requestClassification(rpc, method, data, signal) {
  if (!rpc?.call) throw Error("unavailable")
  if (!navigator.onLine) throw Error("offline")
  const guard = AbortSignal.any([signal, AbortSignal.timeout(method === "model" ? 8000 : 115000)])
  const result = await rpc.call("/traca", method, data, guard)
  guard.throwIfAborted()
  if (!result.ok) throw Error(result.error.code)
  return result.value
}
