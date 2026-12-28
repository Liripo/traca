import { category } from "../skills/traca/scripts/alex.ts"

export function nodeDiameter(count, peak) {
  // Scale by square root, keeping small values legible inside the circle.
  if (count <= 1) return 20
  return 23 + 21 * ((Math.sqrt(count) - 1) / (Math.sqrt(Math.max(3, peak, count)) - 1))
}

export function yearsOf(works) {
  return [
    ...new Set(
      works.map((w) => w.publication_year).filter((y) => Number.isInteger(y) && y > 0 && y <= 9999),
    ),
  ].sort((a, b) => a - b)
}

export function yearRange(years) {
  if (!years.length) return "—"
  return years.length === 1 ? String(years[0]) : years[0] + "–" + years.at(-1)
}

export function featuredPaper(works) {
  return works.reduce((best, work) => {
    const difference = (work.cited_by_count || 0) - (best?.cited_by_count || 0)
    return !best ||
      difference > 0 ||
      (difference === 0 && (work.publication_year || 0) > (best.publication_year || 0))
      ? work
      : best
  }, null)
}

// Keep the full-sample topic labels and time bins. Each chart is narrowed by
// the other chart's selection, while the evidence list uses their intersection.
export function exploreSample(papers, directions, edges, track, nodeId) {
  const trackPapers = track
    ? papers.filter(
        (paper) =>
          (!track.name || directions.byPaper.get(paper)?.name === track.name) &&
          (!track.year ||
            (paper.publication_year >= track.year &&
              paper.publication_year < track.year + track.span)),
      )
    : papers
  const included = new Set(trackPapers)
  const links = track
    ? edges
        .map((edge) => ({ ...edge, papers: edge.papers.filter((w) => included.has(w)) }))
        .filter((edge) => edge.papers.length)
        .sort((a, b) => b.papers.length - a.papers.length)
    : edges
  const selected = links.find((edge) => edge.node.id === nodeId)
  const related = selected ? edges.find((edge) => edge.node.id === nodeId).papers : papers
  const relatedSet = new Set(related)
  const groups = selected
    ? directions.groups
        .map((group) => ({
          ...group,
          works: group.works.filter((w) => relatedSet.has(w)),
        }))
        .filter((group) => group.works.length)
    : directions.groups
  return {
    links,
    selected,
    groups,
    related,
    trackPapers,
    evidence: selected?.papers || trackPapers,
  }
}

export const pageSize = 6

// Every row uses the same year axis and height scale, including after paging.
export function annualActivity(links) {
  const dates = new Set()
  let peak = 0
  for (const edge of links) {
    const counts = new Map()
    for (const { publication_year: y } of edge.papers) {
      if (!Number.isInteger(y) || y < 1 || y > 9999) continue
      dates.add(y)
      const count = (counts.get(y) || 0) + 1
      counts.set(y, count)
      peak = Math.max(peak, count)
    }
  }
  return { years: [...dates].sort((a, b) => a - b), peak }
}

// The table accepts an exact count or inclusive, optionally open-ended bounds.
export function paperCountRange(filter) {
  if (filter == null) return [1, Infinity]
  const { min, max } = typeof filter === "number" ? { min: filter, max: filter } : filter
  if (!/^\d*$/.test(min) || !/^\d*$/.test(max)) return null
  const lower = min === "" ? 1 : Number(min)
  const upper = max === "" ? Infinity : Number(max)
  if (!Number.isSafeInteger(lower) || lower < 1 || lower > upper) return null
  if (max !== "" && !Number.isSafeInteger(upper)) return null
  return [lower, upper]
}

// Search all rows of the selected categories, regardless of the graph's minimum.
export function matchingNodes(links, types, query, countFilter = null) {
  const bounds = paperCountRange(countFilter)
  if (!bounds) return []
  const [lower, upper] = bounds
  const term = query.trim().toLowerCase()
  return links.filter(
    ({ node, papers }) =>
      types.includes(category(node)) &&
      papers.length >= lower &&
      papers.length <= upper &&
      (!term ||
        [node.display_name, node.orcid, node.id].some((text) =>
          text?.toLowerCase().includes(term),
        )),
  )
}

export const defaultMinimum = 3

// Only the graph has a minimum. A table selection can reveal one extra
// connection without expanding the whole network or changing the slider.
export function filterNetwork(links, types, minimum = defaultMinimum, selected = null) {
  const counts = [0, 0, 0, 0]
  const totals = [0, 0, 0, 0]
  const available = new Set()
  const graph = []
  for (const edge of links) {
    const { node, papers } = edge
    const type = category(node)
    totals[type]++
    available.add(type)
    if (papers.length >= minimum || edge === selected) {
      counts[type]++
      if (types.includes(type)) graph.push(edge)
    }
  }
  return { graph, counts, totals, available }
}

export function sortedNodes(graph, sort, desc) {
  const matches = graph.slice()
  const direction = desc ? -1 : 1
  if (sort === "name") {
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })
    matches.sort((a, b) => direction * collator.compare(a.node.display_name, b.node.display_name))
  } else if (sort === "years") {
    const latest = new Map(matches.map((e) => [e, yearsOf(e.papers).at(-1) || 0]))
    matches.sort((a, b) =>
      latest.get(a) && latest.get(b)
        ? direction * (latest.get(a) - latest.get(b))
        : latest.get(b) - latest.get(a),
    )
  } else {
    matches.sort((a, b) => direction * (a.papers.length - b.papers.length))
  }
  return matches
}

export function networkPage(matches, types, selected, offset = 0) {
  const start = offset < matches.length ? offset : 0
  const shown = matches.slice(start, start + pageSize)
  if (!start) {
    for (const type of types) {
      if (!shown.some(({ node }) => category(node) === type)) {
        const first = matches.find(({ node }) => category(node) === type)
        if (first) shown.push(first)
      }
    }
  }
  if (selected && !shown.includes(selected) && matches.includes(selected)) shown.push(selected)
  return { matches, shown, start }
}

// Equal vertical spacing reserves room for two lines of text. The outer
// nodes form two arcs with labels facing away from the center.
export function networkLayout(count) {
  // A short diagonal leaves more room for long names on both sides.
  if (count === 1 || count === 2) {
    return {
      height: 316,
      points: [
        { x: 35, y: 24 },
        { x: 65, y: 76 },
      ].slice(0, count),
    }
  }
  const rows = Math.ceil(count / 2)
  const height = Math.max(316, 76 + (rows - 1) * 62)
  const rx = 26
  const ry = (100 * (0.5 - 38 / height)) / Math.sqrt(0.79)
  const points = Array.from({ length: count }, (_, index) => {
    const side = index % 2 ? 1 : -1
    const n = side === 1 ? Math.floor(count / 2) : rows
    const row = Math.floor(index / 2)
    const dy = (row - (n - 1) / 2) * Math.min(94, (height - 76) / Math.max(1, n - 1))
    const y = (dy / height) * 100
    const radius = rx * Math.sqrt(1 - (y / ry) ** 2)
    return { x: 50 + side * radius, y: 50 + y }
  })
  return { height, points, rx, ry }
}

export function sharedPapers(shown, active) {
  const counts = new Map()
  if (!active) return counts
  const papers = new Set(active.papers)
  for (const edge of shown) {
    if (edge === active) continue
    const count = edge.papers.filter((work) => papers.has(work)).length
    if (count) counts.set(edge, count)
  }
  return counts
}

// Compare equally sized groups of observed years. Missing years do not
// imply inactivity and records with no year are never assigned to a period.
export function researchPeriods(papers, byPaper) {
  const years = yearsOf(papers)
  if (years.length < 2) return []
  const middle = Math.ceil(years.length / 2)
  return [years.slice(0, middle), years.slice(middle)].map((period) => {
    const works = papers.filter((w) => period.includes(w.publication_year))
    const counts = new Map()
    for (const work of works) {
      const group = byPaper.get(work)
      if (!group || group.origin === "unclassified") continue
      counts.set(group, (counts.get(group) || 0) + 1)
    }
    const leading = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 2)
    return {
      years: yearRange(period),
      year: period[0],
      span: period.at(-1) - period[0] + 1,
      count: works.length,
      leading,
      featured: featuredPaper(works),
    }
  })
}
