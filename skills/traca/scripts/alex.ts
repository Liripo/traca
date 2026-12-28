export const modes = ["人物与机构", "论文", "研究方向"]
export const views = ["学术轨迹", "关系网络"]
export type Entity = { id: string; display_name: string; type?: string }
type Author = Entity & { works_count: number; last_known_institutions?: Entity[]; orcid?: string }
export type Work = Entity & {
  publication_date?: string
  publication_year: number | null
  venue?: string
  cited_by_count: number
  doi?: string
  authorships: { author: Entity; institutions: Entity[] }[]
  primary_topic?: Entity
  topics?: Entity[]
  is_authors_truncated?: boolean
}
export type Hit = { entity: Entity; detail: string; paper?: Work; partial?: boolean }
export type Link = { node: Entity; papers: Work[] }
const api = "https://api.openalex.org/"
const fields =
  "id,display_name,publication_date,publication_year,cited_by_count,doi,authorships,primary_topic,topics,is_authors_truncated"

let authorize = (url: string) => url

// Only the standalone desktop prototype and the optional CLI use this hook.
export function useOpenAlexKey(value: string) {
  const key = value.trim()
  authorize = (url) =>
    key ? url + (url.includes("?") ? "&" : "?") + "api_key=" + encodeURIComponent(key) : url
}

// The DSH client supplies its own anonymous reader. Other clients can use
// the direct fetch path by passing an AbortSignal as before.
type Reader = AbortSignal | ((url: string) => Promise<unknown>)

async function request<T>(path: string, signal: Reader): Promise<T> {
  if (typeof signal === "function") return (await signal(api + path)) as T
  const options = { signal, cache: "no-store" as const }
  const response = await fetch(authorize(api + path), options)
  if (response.status === 401 || response.status === 403) throw Error("OpenAlex 拒绝了此次请求")
  if (response.status === 429) throw Error("OpenAlex 查询次数受限，请稍后重试")
  if (response.status === 404) throw Error("未找到对应的 OpenAlex 记录")
  if (!response.ok) throw Error("OpenAlex 请求失败 · " + response.status)
  return (await response.json()) as T
}

export function shortId(entity: Entity) {
  return entity.id.split("/").pop()!
}

export function asHit(entity: Entity, detail = shortId(entity)): Hit {
  return { entity, detail }
}

const aliases = new Map([
  ["麻省理工学院", "Massachusetts Institute of Technology"],
  ["麻省理工", "Massachusetts Institute of Technology"],
  ["清华大学", "Tsinghua University"],
  ["北京大学", "Peking University"],
  ["斯坦福大学", "Stanford University"],
  ["香港中文大学", "Chinese University of Hong Kong"],
  ["上海交通大学", "Shanghai Jiao Tong University"],
  ["浙江大学", "Zhejiang University"],
  ["中国科学院", "Chinese Academy of Sciences"],
  ["微软", "Microsoft"],
  ["谷歌", "Google"],
  ["英伟达", "NVIDIA"],
  ["华为", "Huawei"],
  ["腾讯", "Tencent"],
  ["单细胞", "single-cell"],
  ["单细胞测序", "single-cell sequencing"],
  ["单细胞转录组", "single-cell transcriptomics"],
  ["空间转录组", "spatial transcriptomics"],
  ["单细胞与空间转录组", "single-cell and spatial transcriptomics"],
  ["空间转录组学", "spatial transcriptomics"],
  ["多组学", "multi-omics"],
  ["深度学习", "deep learning"],
  ["机器学习", "machine learning"],
  ["计算机视觉", "computer vision"],
  ["生物信息学", "bioinformatics"],
  ["自然语言处理", "natural language processing"],
  ["大语言模型", "large language models"],
  ["图神经网络", "graph neural networks"],
  ["人工智能", "artificial intelligence"],
])

export function queryTerm(value: string) {
  const term = value.trim()
  return aliases.get(term) ?? term
}

export async function lookup(tab: number, query: string, signal: Reader, authorQuery = query) {
  if (tab === 2) return search(4, query, signal)
  if (
    tab === 1 ||
    /^(?:https?:\/\/openalex\.org\/)?[AIWT]\d+$/i.test(query) ||
    /^(?:doi:|https?:\/\/(?:dx\.)?doi\.org\/|10\.\d{4,9}\/)/i.test(query)
  )
    return search(tab, query, signal)
  const groups = await Promise.allSettled([search(0, authorQuery, signal), search(5, query, signal)])
  const hits = groups.flatMap((result) => (result.status === "fulfilled" ? result.value : []))
  const error = groups.find((result) => result.status === "rejected")
  if (!hits.length && error) throw error.reason
  if (error) for (const hit of hits) hit.partial = true
  return hits.sort(
    (a, b) =>
      Number(b.entity.display_name?.toLowerCase() === queryTerm(query).toLowerCase()) -
      Number(a.entity.display_name?.toLowerCase() === queryTerm(query).toLowerCase()),
  )
}

export async function search(mode: number, query: string, signal: Reader): Promise<Hit[]> {
  const term = encodeURIComponent(queryTerm(query))
  const id = query.match(/^(?:https?:\/\/openalex\.org\/)?([AIWT]\d+)$/i)?.[1].toUpperCase()
  if (id?.startsWith("T") || (mode === 4 && !id)) {
    type Topic = Entity & { works_count: number; subfield?: Entity }
    const list = id
      ? [await request<Topic>("topics/" + id, signal)]
      : (await request<{ results: Topic[] }>("topics?search=" + term + "&per_page=6", signal)).results
    return list.map((t) =>
      asHit(
        t,
        [t.subfield?.display_name, t.works_count == null ? "" : t.works_count + " 篇作品", shortId(t)]
          .filter(Boolean)
          .join("  ·  "),
      ),
    )
  }
  const doi = query.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "")
  if ((mode === 1 && !id) || id?.startsWith("W") || /^10\.\d{4,9}\//.test(doi)) {
    const key = id?.startsWith("W") ? id : "https://doi.org/" + doi
    const works =
      id?.startsWith("W") || /^10\.\d{4,9}\//.test(doi)
        ? [
            await request<Work>(
              "works/" + key.replace(/#/g, "%23").replace(/\?/g, "%3F") + "?select=" + fields,
              signal,
            ),
          ]
        : (
            await request<{ results: Work[] }>(
              "works?search=" + term + "&per_page=10&select=" + fields,
              signal,
            )
          ).results
    return works.map((paper) => ({
      entity: paper,
      paper,
      detail: [
        paper.publication_year,
        paper.authorships
          .slice(0, 3)
          .map((a) => a.author.display_name)
          .join(", "),
        paper.doi,
      ]
        .filter(Boolean)
        .join("  ·  "),
    }))
  }
  if (id?.startsWith("A") || (mode === 0 && !id)) {
    const authors = id
      ? [await request<Author>("authors/" + id, signal)]
      : (await request<{ results: Author[] }>("authors?search=" + term + "&per_page=12", signal)).results
    return authors.map((a) =>
      asHit(
        a,
        [
          "学者",
          a.last_known_institutions?.map((i) => i.display_name).join(" / "),
          a.works_count + " 篇作品",
          a.orcid || shortId(a),
        ]
          .filter(Boolean)
          .join("  ·  "),
      ),
    )
  }
  const kind = mode === 5 ? "education%7Ccompany" : mode === 3 ? "company" : "education"
  const orgs = id
    ? [await request<Author>("institutions/" + id, signal)]
    : (
        await request<{ results: Author[] }>(
          "institutions?search=" + term + "&filter=type:" + kind + "&per_page=12",
          signal,
        )
      ).results
  return orgs.map((a) =>
    asHit(
      a,
      (a.type === "education" ? "学校" : a.type === "company" ? "公司" : "机构") +
        "  ·  " +
        a.works_count +
        " 篇作品  ·  " +
        shortId(a),
    ),
  )
}

export async function publications(hit: Hit, signal: Reader, recent = false, since?: string) {
  const id = shortId(hit.entity)
  const filter = id.startsWith("T")
    ? "primary_topic.id:"
    : id.startsWith("A")
      ? "author.id:"
      : "institutions.id:"
  const dates = since ? ",from_publication_date:" + since : ""
  const order = recent ? "publication_date:desc" : "cited_by_count:desc,publication_year:desc"
  const result = await request<{ results: Work[]; meta: { count: number } }>(
    "works?filter=" + filter + id + dates + "&per_page=100&sort=" + order + "&select=" + fields,
    signal,
  )
  return { papers: result.results, total: result.meta.count, recent }
}

export {
  analyzeDirections,
  direction,
  groupByDirection,
  sourceTopic,
  type DirectionGroup,
} from "./directions.ts"

export function category(node: Entity) {
  return node.type === "education" ? 2 : node.type === "company" ? 3 : 1
}

export function relations(papers: Work[], center: Entity, mode: number) {
  const edges = new Map<string, Link>()
  for (const paper of papers) {
    const seen = new Set<string>()
    for (const entry of paper.authorships) {
      const nodes = [
        entry.author,
        ...(entry.institutions ?? []).filter((i) => i.type === "education" || i.type === "company"),
      ]
      for (const node of nodes) {
        if (!node?.id || (mode && category(node) !== mode) || seen.has(node.id) || node.id === center.id)
          continue
        seen.add(node.id)
        const edge = edges.get(node.id) ?? { node, papers: [] }
        edge.papers.push(paper)
        edges.set(node.id, edge)
      }
    }
  }
  return Array.from(edges.values()).sort((a, b) => b.papers.length - a.papers.length)
}
