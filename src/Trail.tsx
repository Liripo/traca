import { computed, Scroll, signal, Text, token, View, windowSize } from "nsh"
import type { DirectionGroup, Work } from "./alex"
import { Action, Dot, Options } from "./ui"

export type Period = { name: string; year: number; span: number }

export function matches(paper: Work, period: Period, group: string) {
  const year = paper.publication_year
  return (
    (!period.name || period.name === group) &&
    (!period.year || (!!year && year >= period.year && year < period.year + period.span))
  )
}

export function Trail(props: {
  papers: Work[]
  groups: DirectionGroup[]
  filter: Period
  pick: (period: Period) => void
}) {
  const groups = props.groups
  const years = props.papers.map((p) => p.publication_year).filter((y): y is number => !!y)
  const start = Math.min(...years)
  const end = Math.max(...years)
  const step = signal(1)
  const tones = [
    "chart-1",
    "chart-2",
    "chart-4",
    "chart-3",
    "chart-5",
    "chart-6",
    "chart-7",
    "chart-8",
    "chart-9",
    "chart-10",
  ] as const
  const cell = () =>
    Math.max(
      step() === 1 ? 30 : 64,
      Math.min(
        72,
        Math.floor(
          (Math.min(1152, windowSize().width) - (windowSize().width < 810 ? 114 : 378) - 160) /
            columns().length,
        ),
      ),
    )
  const columns = computed(() =>
    Array.from(
      { length: years.length ? Math.floor((end - start) / step()) + 1 : 0 },
      (_, i) => start + i * step(),
    ),
  )
  const caption = (y: number) =>
    step() === 1 || y === end ? String(y) : y + "–" + String(Math.min(y + step() - 1, end)).slice(-2)
  const active = (name: string, y: number) => props.filter.name === name && props.filter.year === y
  function pick(name: string, year: number) {
    if (active(name, year)) props.pick({ name: "", year: 0, span: step() })
    else props.pick({ name, year, span: step() })
  }
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap items-center justify-between gap-2">
        <Text class="text-sm text-muted-foreground">圆越大，论文越多</Text>
        <Options
          plain
          items={["按年", "每 2 年", "每 5 年"]}
          value={[1, 2, 5].indexOf(step())}
          onSelect={(i) => {
            step.set([1, 2, 5][i])
            props.pick({ name: "", year: 0, span: step() })
          }}
        />
      </View>
      <Scroll horizontal class="shrink-0" contentClass="grow">
        <View class="grow">
          <View class="flex-row">
            <View class="w-40 justify-center">
              <Text class="text-sm font-medium text-muted-foreground">研究方向</Text>
            </View>
            {columns().map((y) => (
              <View style={{ width: cell() }}>
                <Action label={caption(y)} selected={active("", y)} onPress={() => pick("", y)}>
                  <Text class="text-xs text-muted-foreground">{caption(y)}</Text>
                </Action>
              </View>
            ))}
          </View>
          {groups.map((group, i) => {
            const color = () => token(tones[i % tones.length])
            const count = (year: number) =>
              group.works.filter(
                (p) =>
                  p.publication_year && p.publication_year >= year && p.publication_year < year + step(),
              ).length
            const range = computed(() => columns().filter(count))
            return (
              <View class="flex-row items-center border-t border-border">
                <View class="w-40">
                  <Action
                    label={group.name}
                    selected={active(group.name, 0)}
                    onPress={() => pick(group.name, 0)}
                  >
                    <View class="w-2 h-2 rounded-full" style={{ backgroundColor: color() }} />
                    <Text
                      class="flex-1 text-sm font-medium text-foreground"
                      style={{ numberOfLines: 2 }}
                    >
                      {group.name}
                    </Text>
                    <Text class="text-xs text-muted-foreground">{group.works.length}</Text>
                  </Action>
                </View>
                {columns().map((y) => (
                  <View class="h-12 justify-center" style={{ width: cell() }}>
                    {y >= range()[0] && y <= range()[range().length - 1] && (
                      <View
                        class="absolute h-px opacity-40"
                        style={{
                          backgroundColor: color(),
                          left: y === range()[0] ? "50%" : 0,
                          right: y === range()[range().length - 1] ? "50%" : 0,
                        }}
                      />
                    )}
                    {count(y) > 0 && (
                      <Dot
                        label={group.name + " · " + caption(y) + " · " + count(y) + " 篇"}
                        selected={active(group.name, y)}
                        count={count(y)}
                        color={color()}
                        onPress={() => pick(group.name, y)}
                      />
                    )}
                  </View>
                ))}
              </View>
            )
          })}
        </View>
      </Scroll>
      <Text class="text-xs text-muted-foreground">
        优先使用 OpenAlex 主题，缺失时按标题中的共同词组聚类。选择圆点、方向或年份筛选论文。
      </Text>
    </View>
  )
}
