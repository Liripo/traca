import {
  colorScheme,
  mount,
  Scroll,
  setColorScheme,
  signal,
  type ScrollRef,
  Text,
  View,
  windowSize,
} from "nsh"
import { modes, publications, lookup, queryTerm, useOpenAlexKey, type Hit } from "./src/alex"
import { Paper, Profile } from "./src/Profile"
import { Action, Options, SearchBar } from "./src/ui"
import { AccessKey } from "./src/ui"
import { Field, Mark } from "./src/ui/Field"

const hints = [
  "输入人物、学校、公司或 OpenAlex ID",
  "输入论文标题或 DOI",
  "输入研究方向，如单细胞或 single-cell",
]
type Page =
  | { kind: "results"; query: string; mode: number; hits: Hit[] }
  | { kind: "paper"; hit: Hit }
  | { kind: "profile"; hit: Hit; sample: Awaited<ReturnType<typeof publications>> }

function App() {
  const query = signal("")
  const mode = signal(0)
  const history = signal<Page[]>([])
  const settings = signal(false)
  const hasKey = signal(false)
  const loading = signal(false)
  const error = signal("")
  const narrow = () => windowSize().width < 650
  const home = () => history().length === 0
  const pages = () => history().slice(-1)
  let scroll: ScrollRef
  let controller: AbortController | undefined
  let retry: (() => void) | undefined

  function reset() {
    controller?.abort()
    controller = undefined
    loading.set(false)
    error.set("")
    retry = undefined
  }

  function back() {
    reset()
    history.update((h) => h.slice(0, -1))
    scroll.scrollTo({ y: 0 })
  }

  async function load(request: (signal: AbortSignal) => Promise<Page>, replace = false) {
    reset()
    const active = new AbortController()
    controller = active
    loading.set(true)
    const timeout = setTimeout(() => active.abort(), 25000)
    try {
      const page = await request(active.signal)
      if (controller !== active) return
      scroll.scrollTo({ y: 0 })
      history.set([...(replace ? [] : history().slice(-15)), page])
    } catch (e) {
      if (controller !== active) return
      retry = () => load(request, replace)
      error.set(
        e instanceof Error && e.message.includes("OpenAlex")
          ? e.message
          : "无法连接 OpenAlex，请检查网络后重试",
      )
    } finally {
      clearTimeout(timeout)
      if (controller === active) loading.set(false)
    }
  }

  function submit() {
    const term = query().trim()
    const category = mode()
    if (!term) {
      reset()
      error.set(hints[category])
      return
    }
    load(
      async (signal) => ({
        kind: "results",
        query: term,
        mode: category,
        hits: await lookup(category, term, signal),
      }),
      true,
    )
  }

  function explore(hit: Hit, recent = false) {
    reset()
    scroll.scrollTo({ y: 0 })
    if (hit.paper) history.update((h) => [...h.slice(-15), { kind: "paper", hit }])
    else
      load(async (signal) => ({ kind: "profile", hit, sample: await publications(hit, signal, recent) }))
  }

  return (
    <View class="flex-1 bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {home() && <Field />}
      <View
        class={
          narrow() ? "flex-row items-center px-4 h-16 gap-2" : "flex-row items-center px-8 h-20 gap-3"
        }
      >
        <Action
          label="研迹首页"
          onPress={() => {
            reset()
            history.set([])
            query.set("")
          }}
        >
          <Mark />
          <Text class="text-2xl font-bold text-foreground">Traca</Text>
          <Text class="text-lg font-medium text-muted-foreground">研迹</Text>
        </Action>
        <View class="flex-1" />
        <Action
          label={hasKey() ? "已设置密钥" : "API 密钥"}
          selected={settings()}
          onPress={() => settings.update((v) => !v)}
        />
        {!home() && <Action icon="back" label="返回" onPress={back} />}
        <Action
          label="切换主题"
          icon={colorScheme() === "dark" ? "sun" : "moon"}
          onPress={() => setColorScheme(colorScheme() === "dark" ? "light" : "dark")}
        >
          <View />
        </Action>
      </View>
      <Scroll ref={(node) => (scroll = node)} class="flex-1" contentClass="grow items-center pb-10">
        <View class={home() ? "w-full max-w-3xl px-5 gap-4" : "w-full max-w-6xl px-5 gap-3"}>
          <If when={settings()}>
            <AccessKey
              configured={hasKey()}
              save={(key) => {
                useOpenAlexKey(key)
                hasKey.set(!!key)
                settings.set(false)
              }}
              close={() => settings.set(false)}
            />
          </If>
          <If when={home()}>
            <View
              style={{ height: Math.max(28, windowSize().height * 0.25 - 80 - (settings() ? 120 : 0)) }}
            />
            <View class="items-center gap-4 mb-5">
              <Text
                class={
                  narrow() ? "text-3xl font-bold text-foreground" : "text-5xl font-bold text-foreground"
                }
              >
                探索<Text class="text-primary">学术轨迹</Text>
              </Text>
              <Text class="text-base text-muted-foreground text-center">
                从学者、论文或研究主题出发，追踪研究方向与合作网络
              </Text>
            </View>
          </If>
          <If when={home() || pages()[0]?.kind === "results"}>
            <View class="gap-3">
              <View class="items-center">
                <Options
                  items={modes}
                  compact={narrow()}
                  value={mode()}
                  onSelect={(i) => {
                    reset()
                    mode.set(i)
                  }}
                />
              </View>
              <SearchBar
                value={query()}
                hint={hints[mode()]}
                change={(v) => {
                  reset()
                  query.set(v)
                }}
                submit={submit}
              />
              {home() && (
                <Text class="text-sm text-muted-foreground text-center">通过 OpenAlex 实时检索</Text>
              )}
            </View>
          </If>
          <If when={loading() || !!error()}>
            <View class="flex-row items-center justify-center gap-2 bg-card rounded-xl p-3">
              <Text class="text-sm text-foreground shrink">
                {loading() ? "正在查询 OpenAlex…" : error()}
              </Text>
              {loading() && <Action label="取消" onPress={reset} />}
              {!loading() && !!retry && <Action label="重试" onPress={() => retry?.()} />}
            </View>
          </If>
          <Each of={pages()} key={(p) => p}>
            {(page) => <PageContent page={page()} explore={explore} />}
          </Each>
        </View>
      </Scroll>
    </View>
  )
}

function PageContent(props: { page: Page; explore: (hit: Hit, recent?: boolean) => void }) {
  const page = props.page
  if (page.kind === "results") return <Results page={page} explore={props.explore} />
  if (page.kind === "paper") return <Paper hit={page.hit} explore={props.explore} />
  return <Profile hit={page.hit} sample={page.sample} explore={props.explore} />
}

function Results(props: { page: Extract<Page, { kind: "results" }>; explore: (hit: Hit) => void }) {
  return (
    <View class="gap-2 bg-card p-4 border border-border rounded-2xl">
      <Text class="text-lg font-semibold text-foreground">
        {props.page.query} · {props.page.hits.length} 条候选记录
      </Text>
      {queryTerm(props.page.query) !== props.page.query && (
        <Text class="text-sm text-primary">OpenAlex 检索词 · {queryTerm(props.page.query)}</Text>
      )}
      {props.page.hits[0]?.partial && (
        <Text class="text-muted-foreground">部分查询失败，仅显示已返回的记录</Text>
      )}
      {!props.page.hits.length && (
        <Text class="text-muted-foreground">没有匹配的记录，试试英文名称、DOI 或 OpenAlex ID</Text>
      )}
      {props.page.hits.map((hit) => (
        <Action label={hit.entity.display_name} row onPress={() => props.explore(hit)}>
          <View class="gap-1 flex-1">
            <Text class="font-semibold text-foreground">{hit.entity.display_name}</Text>
            <Text class="text-sm text-muted-foreground">{hit.detail}</Text>
          </View>
        </Action>
      ))}
    </View>
  )
}

mount(App)
