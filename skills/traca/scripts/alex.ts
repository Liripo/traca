export const modes = ["人物与机构", "论文", "研究方向"]
export const views = ["学术轨迹", "关系网络"]
export type Entity = { id: string; display_name: string; type?: string }
type Author = Entity & { works_count: number; last_known_institutions?: Entity[]; orcid?: string }
export type Work = Entity & {
  publication_date?: string
  publication_year: number | null
  cited_by_count: number
  doi?: string
  authorships: { author: Entity; institutions: Entity[] }[]
  primary_topic?: Entity
  is_authors_truncated?: boolean
}
export type Hit = { entity: Entity; detail: string; paper?: Work; partial?: boolean }
export type Link = { node: Entity; papers: Work[] }
const api = "https://api.openalex.org/"
const fields =
  "id,display_name,publication_date,publication_year,cited_by_count,doi,authorships,primary_topic,is_authors_truncated"

let sessionKey = ""

export function useOpenAlexKey(value: string) {
  sessionKey = value.trim()
}

// A plugin panel can supply its own transient key without changing other views.
const requestKeys = new WeakMap<AbortSignal, string>()
export function forRequest(signal: AbortSignal, key: string) {
  requestKeys.set(signal, key.trim())
  return signal
}

async function request<T>(path: string, signal: AbortSignal): Promise<T> {
  const separator = path.includes("?") ? "&" : "?"
  const accessKey = requestKeys.get(signal) ?? sessionKey
  const key = accessKey ? separator + "api_key=" + encodeURIComponent(accessKey) : ""
  const options = { signal, cache: "no-store" as const }
  const response = await fetch(api + path + key, options)
  if (response.status === 401 || response.status === 403)
    throw Error("OpenAlex 拒绝访问，请检查 API 密钥")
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

export async function lookup(tab: number, query: string, signal: AbortSignal, authorQuery = query) {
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

export async function search(mode: number, query: string, signal: AbortSignal): Promise<Hit[]> {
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

export async function publications(hit: Hit, signal: AbortSignal, recent = false, since?: string) {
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

const cellThemes: [string, RegExp][] = [
  ["空间转录组", /spatial transcript|spatially resolved|slide-seq|merfish|空间转录/i],
  ["细胞图谱", /cell atlas|cell landscape|atlas of|cellular atlas|细胞图谱/i],
  ["细胞谱系与发育", /lineage|cell fate|differentiation|embryo|pseudotime|发育|分化/i],
  ["单细胞多组学", /multi-?omi|chromatin|epigenom|atac-seq|multi-?modal integr|多组学/i],
  ["免疫与肿瘤", /immune|tumou?r|cancer|lymphocyte|t cell\b|carcinoma|肿瘤|免疫/i],
  [
    "单细胞分析方法",
    /rna velocity|single.cell.*(analysis|integrat|cluster|data)|scrna.seq|单细胞.*分析/i,
  ],
  ["单细胞转录组", /single.cell.*(?:transcript|rna|sequenc)|single.nucleus.*rna|snrna.seq|单细胞转录组/i],
]
const visionThemes: [string, RegExp][] = [
  [
    "图像处理",
    /haze|matting|filtering|guided filter|image completion|warping|rotation|super.resolution|image styl|image restor|image transform|stereo match|panoramic|inpaint|patch offsets/i,
  ],
  [
    "检索与编码",
    /quantization|hashing|inverted index|binary cod|sparse coding|nearest.neighbor|similarity metric|dimensionality reduction/i,
  ],
  [
    "检测与分割",
    /detect|segment|r-cnn|boxsup|scribble|instance-sensitive|stuff|pointrend|tensormask|region proposal|localization/i,
  ],
  [
    "生成模型",
    /generat|diffus|mean flow|normalizing flow|language flows|compressed tokenizer|adversarial net/i,
  ],
  [
    "自监督与预训练",
    /supervis|pre.?train|siamese|contrast|autoencoder|transfer learning|labels necessary|representation learn|data distill|denois.*feature/i,
  ],
  [
    "视频与三维视觉",
    /video|spatiotemporal|3d|motion|trajectory|action recognition|tetsphere|temporal|point cloud|human.object|tracking/i,
  ],
  [
    "网络架构与训练",
    /network|residual|rectifier|normalization|sgd|backprop|deep learning|transformer|pooling|design spaces|convolution|gradient|new learning|deep belief/i,
  ],
  [
    "视觉识别与数据集",
    /imagenet|dataset|recognition|categorization|classification|visual concept|visual learning|object categor|natural scene|image database|fine.grained/i,
  ],
  [
    "视觉与语言",
    /language|caption|visual genome|visual question|image description|semantic alignment|multimodal|vision.and.language|sentence/i,
  ],
  ["机器人与交互", /robot|grasp|manipulation|embodied|interactive|navigation|imitation learning/i],
]

export function direction(paper: Work) {
  const topic = paper.primary_topic?.display_name
  // Generic vision keywords (e.g. "detection") also occur in other fields.
  const singleCell = topic === "Single-cell and spatial transcriptomics"
  for (const [name, pattern] of cellThemes) {
    if (pattern.test(paper.display_name)) return name
  }
  if (singleCell) return "单细胞与空间转录组"
  return visionThemes.find(([, pattern]) => pattern.test(paper.display_name))?.[0] || topic || "其他研究"
}

export function groupByDirection(papers: Work[]) {
  const groups = new Map<string, Work[]>()
  for (const paper of papers) {
    const name = direction(paper)
    const group = groups.get(name) ?? []
    group.push(paper)
    groups.set(name, group)
  }
  return Array.from(groups, ([name, works]) => ({ name, works })).sort(
    (a, b) => b.works.length - a.works.length,
  )
}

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
