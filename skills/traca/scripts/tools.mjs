import {
  useOpenAlexKey,
  queryTerm,
  lookup,
  search,
  publications,
  relations,
  asHit,
  shortId,
  groupByDirection,
  direction,
} from "./alex.ts"

useOpenAlexKey(process.env.OPENALEX_API_KEY || "")

const kinds = ["author", "paper", "school", "company", "topic", "entity"]
const networks = ["all", "people", "schools", "companies"]
const textField = { type: "string", minLength: 1, maxLength: 500 }
const entityId = {
  type: "string",
  pattern: "^[AIT][0-9]+$",
  description: "OpenAlex author, institution or topic ID",
}
const limit = { type: "integer", minimum: 1, maximum: 30, default: 10 }

function tool(name, description, properties, required) {
  return {
    name,
    description,
    inputSchema: { type: "object", properties, required, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
  }
}

export const tools = [
  tool(
    "traca_search",
    "Search OpenAlex by name, title, DOI or direction. Use topic for 单细胞 and entity for a combined person, school or company search. Resolve ambiguous matches before analysis.",
    { kind: { type: "string", enum: kinds }, query: textField },
    ["kind", "query"],
  ),
  tool(
    "traca_trail",
    "Group the 100 most cited records by title keywords or primary topic and year. Counts reflect the sample only.",
    { id: entityId, limit },
    ["id"],
  ),
  tool(
    "traca_network",
    "Find people or affiliations on the 100 most cited works. Includes coauthors' institutions. Not employment history.",
    { id: entityId, network: { type: "string", enum: networks }, limit },
    ["id"],
  ),
  tool(
    "traca_recent",
    "Get recent works by publication date for a direction, scholar or institution. Use since as an inclusive YYYY-MM-DD date.",
    { id: entityId, since: { type: "string", format: "date" }, limit },
    ["id"],
  ),
]

function reference(entity) {
  return { id: shortId(entity), name: entity.display_name, url: entity.id }
}
function citation(work) {
  return {
    ...reference(work),
    date: work.publication_date,
    authorsTruncated: !!work.is_authors_truncated || work.authorships.length > 6,
    year: work.publication_year,
    doi: work.doi,
    citations: work.cited_by_count,
    topic: work.primary_topic && reference(work.primary_topic),
    direction: direction(work),
    authors: work.authorships
      .slice(0, 6)
      .filter((a) => a.author.id)
      .map((a) => reference(a.author)),
  }
}

export async function call(name, args, parentSignal) {
  const schema = tools.find((t) => t.name === name)?.inputSchema
  if (
    !schema ||
    !args ||
    Array.isArray(args) ||
    typeof args !== "object" ||
    Object.keys(args).some((k) => !Object.hasOwn(schema.properties, k))
  )
    throw Error("Invalid tool or parameters")
  const timeout = AbortSignal.timeout(25000)
  const signal = parentSignal ? AbortSignal.any([parentSignal, timeout]) : timeout
  if (name === "traca_search") {
    const mode = kinds.indexOf(args.kind)
    if (mode < 0 || typeof args.query !== "string" || !args.query.trim() || args.query.length > 500)
      throw Error("Invalid search kind or query")
    const hits = await (args.kind === "entity"
      ? lookup(0, args.query.trim(), signal)
      : search(mode, args.query.trim(), signal))
    return {
      query: args.query.trim(),
      term: queryTerm(args.query),
      kind: args.kind,
      partial: !!hits[0]?.partial,
      results: hits.map((h) =>
        h.paper ? citation(h.paper) : { ...reference(h.entity), detail: h.detail },
      ),
    }
  }
  const size = args.limit === undefined ? 10 : args.limit
  if (
    !Number.isInteger(size) ||
    size < 1 ||
    size > 30 ||
    typeof args.id !== "string" ||
    !/^[AIT][0-9]+$/.test(args.id)
  )
    throw Error("Invalid limit or OpenAlex ID")
  if (
    args.since !== undefined &&
    (typeof args.since !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(args.since) ||
      !Number.isFinite(Date.parse(args.since)) ||
      new Date(args.since).toISOString().slice(0, 10) !== args.since)
  )
    throw Error("Invalid date")
  const mode = networks.indexOf(args.network === undefined ? "all" : args.network)
  if (name === "traca_network" && mode < 0) throw Error("Unknown network")
  const center = { id: "https://openalex.org/" + args.id, display_name: args.id }
  const recent = name === "traca_recent"
  const { papers, total } = await publications(asHit(center), signal, recent, args.since)
  if (recent) return { id: args.id, since: args.since, total, works: papers.slice(0, size).map(citation) }
  const summary = {
    id: args.id,
    total,
    sample: papers.length,
    order: "cited_by_count:desc",
    truncatedAuthorships: papers.some((w) => w.is_authors_truncated),
  }
  if (name === "traca_network")
    return {
      ...summary,
      network: args.network ?? "all",
      nodes: relations(papers, center, mode)
        .slice(0, size)
        .map((edge) => ({
          ...reference(edge.node),
          category: edge.node.type || "person",
          count: edge.papers.length,
          evidence: edge.papers.map(shortId),
        })),
    }
  return {
    ...summary,
    tracks: groupByDirection(papers).map((g) => {
      const years = {}
      for (const w of g.works) {
        const year = w.publication_year ?? "unknown"
        years[year] = (years[year] ?? 0) + 1
      }
      return { name: g.name, years, count: g.works.length }
    }),
    works: papers.slice(0, size).map(citation),
  }
}
