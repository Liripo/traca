import { Trail, matches, type Period } from "./Trail"
import { GraphView, createGraphController } from "nsh-graph"
import { computed, openUrl, reduceMotion, signal, Text, token, View, windowSize } from "nsh"
import {
  category,
  analyzeDirections,
  direction,
  asHit,
  relations,
  shortId,
  views,
  type Hit,
  type Link,
  type publications,
} from "./alex"
import { Action, Options } from "./ui"

type Sample = Awaited<ReturnType<typeof publications>>
type Explore = (hit: Hit, recent?: boolean) => void

function RecordLink(props: { url: string }) {
  const failed = signal(false)
  async function visit() {
    try {
      failed.set(!(await openUrl(props.url)).opened)
    } catch {
      failed.set(true)
    }
  }
  return <Action icon="link" label={failed() ? "无法打开，重试" : "原始记录"} onPress={visit} />
}

export function Paper(props: { hit: Hit; explore: Explore }) {
  const work = props.hit.paper!
  return (
    <View class="gap-4">
      <Text class="text-2xl font-bold text-foreground">{work.display_name}</Text>
      <Text class="text-muted-foreground">
        {work.publication_year ?? "年份未知"} · 被引 {work.cited_by_count} 次
      </Text>
      <View class="flex-row">
        <RecordLink url={work.doi || work.id} />
      </View>
      <Text class="text-lg font-semibold text-foreground">选择作者查看学术轨迹</Text>
      {work.is_authors_truncated && <Text class="text-muted-foreground">OpenAlex 仅返回部分作者</Text>}
      {work.authorships
        .filter((a) => a.author.id)
        .map((a) => (
          <Action row label={a.author.display_name} onPress={() => props.explore(asHit(a.author))}>
            <View class="flex-1 gap-1">
              <Text class="font-medium text-foreground">{a.author.display_name}</Text>
              <Text class="text-sm text-muted-foreground">
                {a.institutions.map((i) => i.display_name).join(" / ") || shortId(a.author)}
              </Text>
            </View>
          </Action>
        ))}
    </View>
  )
}

const categories = ["全部", "人物", "学校", "公司"]
function color(kind: number) {
  return token((["primary", "chart-2", "chart-1", "chart-3"] as const)[kind])
}

function Graph(props: { links: Link[]; center: string; select: (edge?: Link) => void }) {
  const controller = createGraphController()
  const graph = computed(() => {
    const visible = props.links.slice(0, 10)
    // Keep each category visible even when one kind dominates the ranking.
    for (const kind of [1, 2, 3]) {
      if (visible.some((l) => category(l.node) === kind)) continue
      const first = props.links.find((l) => category(l.node) === kind)
      if (first) visible.push(first)
    }
    const compact = windowSize().width < 920
    const rows = Math.ceil(visible.length / 2)
    const gap = compact ? 92 : 74
    const offset = compact ? 115 : 255
    return {
      nodes: [
        {
          id: "center",
          caption: props.center.slice(0, 26) + (props.center.length > 26 ? "…" : ""),
          size: 22,
          color: token("foreground"),
          x: 0,
          y: 0,
          pinned: true,
        },
        ...visible.map((link, i) => ({
          x: (i % 2 === 0 ? -1 : 1) * offset,
          y: (Math.floor(i / 2) - (rows - 1) / 2) * gap,
          pinned: true,
          id: link.node.id,
          caption: link.node.display_name
            .replace(/ \([^()]+\)$/, "")
            .replace("University", "Univ.")
            .replace("Institute of Technology", "Inst. of Tech."),
          category: categories[category(link.node)],
          color: color(category(link.node)),
          size: 6 + Math.sqrt(link.papers.length) * 2,
        })),
      ],
      edges: visible.map((link) => ({
        from: "center",
        to: link.node.id,
        width: 1 + Math.log(link.papers.length),
        caption: link.papers.length + " 篇",
      })),
    }
  })
  return (
    <View class="gap-2">
      <GraphView
        controller={controller}
        data={graph()}
        layout="force"
        arrows={false}
        reduceMotion={reduceMotion()}
        colors={{ text: token("foreground"), surface: token("card"), selection: token("primary") }}
        labelMode="always"
        style={{ height: 396 }}
        accessibilityLabel="学术关系网络"
        onSelectionChange={(selection) => {
          const id =
            selection?.kind === "node"
              ? selection.node.id
              : selection?.kind === "edge"
                ? selection.edge.to
                : ""
          props.select(props.links.find((edge) => edge.node.id === id))
        }}
      />
      <View class="flex-row flex-wrap items-center gap-2">
        {categories.slice(1).map((name, i) => (
          <View class="flex-row items-center gap-1">
            <View class="w-2 h-2 rounded-full" style={{ backgroundColor: color(i + 1) }} />
            <Text class="text-xs text-muted-foreground">{name}</Text>
          </View>
        ))}
        <View class="flex-1" />
        <Action label="缩小" onPress={() => controller.zoomOut()} />
        <Action label="放大" onPress={() => controller.zoomIn()} />
        <Action label="适应窗口" onPress={() => controller.fit()} />
      </View>
    </View>
  )
}

export function Profile(props: { hit: Hit; sample: Sample; explore: Explore }) {
  const compact = () => windowSize().width < 810
  const view = signal(0)
  const period = signal<Period>({ name: "", year: 0, span: 1 })
  const edge = signal<Link | undefined>(undefined)

  const limit = signal(10)
  const linkLimit = signal(8)
  const papers = props.sample.papers
  const directions = analyzeDirections(papers)
  const kind = signal(0)
  const links = computed(() => relations(papers, props.hit.entity, kind()))
  const filtered = computed(() =>
    (edge()?.papers ?? papers).filter((p) => matches(p, period(), direction(p, directions))),
  )
  function change(next: number) {
    view.set(next)
    kind.set(0)
    period.set({ name: "", year: 0, span: 1 })
    edge.set(undefined)

    limit.set(10)
    linkLimit.set(8)
  }
  function select(link: Link) {
    edge.set(edge() === link ? undefined : link)
    limit.set(10)
  }
  return (
    <View class={compact() ? "gap-4" : "flex-row gap-6"}>
      <View class={compact() ? "gap-3" : "w-60 gap-4"}>
        <Text class="text-2xl font-bold text-foreground">{props.hit.entity.display_name}</Text>
        <Text class="text-sm text-muted-foreground" style={{ numberOfLines: 5 }}>
          {props.hit.detail}
        </Text>
        <View class="flex-row flex-wrap gap-1">
          <RecordLink url={props.hit.entity.id} />
          <Action
            label={props.sample.recent ? "查看高引" : "查看最新"}
            icon="paper"
            onPress={() => props.explore(props.hit, !props.sample.recent)}
          />
        </View>
        <Options graph compact={compact()} items={views} value={view()} onSelect={change} />
      </View>
      <View class="flex-1 min-w-0 gap-4">
        <View class="gap-3 bg-card rounded-2xl border border-border p-4">
          <Text class="text-lg font-semibold text-foreground">{views[view()]}</Text>
          <Text class="text-sm text-muted-foreground">
            OpenAlex 共 {props.sample.total} 篇，分析其中{props.sample.recent ? "最近发表" : "被引最多"}
            的 {papers.length} 篇
          </Text>
          {!papers.length && <Text class="text-muted-foreground">该记录暂无可分析的论文</Text>}
          <If when={view() === 0 && papers.length > 0}>
            <Trail
              papers={papers}
              groups={directions.groups}
              filter={period()}
              pick={(next) => {
                period.set(next)
                limit.set(10)
              }}
            />
          </If>
          <If when={view() > 0}>
            <Options
              plain
              items={categories}
              value={kind()}
              onSelect={(i) => {
                change(1)
                kind.set(i)
              }}
            />
            <Text class="text-sm text-muted-foreground">
              图中优先显示共同署名篇数最多的节点，含合作者单位。点击节点筛选论文。
            </Text>
            {links().length === 0 && <Text class="text-foreground">这些论文中暂无对应的署名记录</Text>}
            <If when={links().length > 0}>
              <Graph
                links={links()}
                center={props.hit.entity.display_name}
                select={(link) => {
                  edge.set(link)
                  limit.set(10)
                }}
              />
              <View class="flex-row flex-wrap gap-1">
                {links()
                  .slice(0, linkLimit())
                  .map((link) => (
                    <Action
                      label={link.node.display_name + " · " + link.papers.length}
                      selected={edge() === link}
                      onPress={() => select(link)}
                    >
                      <View
                        class="w-2 h-2 rounded-full"
                        style={{ backgroundColor: color(category(link.node)) }}
                      />
                      <Text class="text-sm text-foreground shrink">
                        {link.node.display_name} · {link.papers.length}
                      </Text>
                    </Action>
                  ))}
              </View>
              {links().length > linkLimit() && (
                <Action label="更多关系" onPress={() => linkLimit.update((n) => n + 16)} />
              )}
            </If>
          </If>
        </View>
        <View class="flex-row items-center gap-2 flex-wrap">
          <Text class="text-lg font-semibold text-foreground">
            {edge()?.node.display_name ??
              ([
                period().name,
                period().year
                  ? period().year + (period().span > 1 ? "–" + (period().year + period().span - 1) : "")
                  : "",
              ]
                .filter(Boolean)
                .join(" · ") ||
                "全部")}{" "}
            · {filtered().length} 篇论文
          </Text>
          {!!edge() && (
            <Action label="继续探索" icon="chart" onPress={() => props.explore(asHit(edge()!.node))} />
          )}
          {!!(edge() || period().year || period().name) && (
            <Action label="清除筛选" onPress={() => change(view())} />
          )}
        </View>
        {filtered().length === 0 && <Text class="text-muted-foreground">当前筛选条件下没有论文</Text>}
        {filtered()
          .slice(0, limit())
          .map((p) => (
            <Action
              row
              label={p.display_name}
              onPress={() => props.explore({ entity: p, detail: shortId(p), paper: p })}
            >
              <Text class="text-sm font-semibold text-primary">{p.publication_year ?? "未知"}</Text>
              <View class="flex-1 gap-1">
                <Text class="font-medium text-foreground">{p.display_name}</Text>
                <Text class="text-sm text-muted-foreground">
                  {direction(p, directions)} · 被引 {p.cited_by_count} 次
                </Text>
              </View>
            </Action>
          ))}
        {filtered().length > limit() && (
          <Action label="更多论文" onPress={() => limit.update((n) => n + 10)} />
        )}
      </View>
    </View>
  )
}
