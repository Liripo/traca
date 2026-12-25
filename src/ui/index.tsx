import { signal, openUrl, Canvas, Path2D, reduceMotion, Text, token, View, type JSX } from "nsh"
import { Button, Input, Tab, Tabs } from "nsh/base"

const motion = () => ({
  transitionProperty: "background-color",
  transitionDuration: reduceMotion() ? 0 : 140,
  transitionTimingFunction: "ease-out" as const,
})

const paths = {
  search: "M10 3 A7 7 0 1 0 10 17 A7 7 0 1 0 10 3 M15 15 L21 21",
  back: "M20 12 H4 M11 5 L4 12 L11 19",
  next: "M9 5 L16 12 L9 19",
  moon: "M21 14 A9 9 0 0 1 10 3 A9 9 0 1 0 21 14",
  sun: "M12 7 A5 5 0 1 0 12 17 A5 5 0 1 0 12 7 M12 1 V3 M12 21 V23 M1 12 H3 M21 12 H23 M4 4 L5.5 5.5 M18.5 18.5 L20 20 M4 20 L5.5 18.5 M18.5 5.5 L20 4",
  person: "M12 3 A4 4 0 1 0 12 11 A4 4 0 1 0 12 3 M4 21 V19 Q4 14 12 14 Q20 14 20 19 V21",
  paper: "M5 2 H14 L20 8 V22 H5 Z M14 2 V8 H20 M9 12 H16 M9 16 H14",
  school: "M2 8 L12 2 L22 8 Z M5 11 V18 M12 11 V18 M19 11 V18 M2 21 H22",
  company: "M3 22 V3 H15 V22 M15 9 H21 V22 H3 M7 7 H11 M7 11 H11 M7 15 H11",
  chart: "M3 19 L8 10 L14 14 L21 4 M15 4 H21 V10",
  link: "M10 14 L14 10 M9 8 L13 4 A5 5 0 0 1 20 11 L16 15 M15 16 L11 20 A5 5 0 0 1 4 13 L8 9",
}
type IconName = keyof typeof paths

export function Icon(props: { name: IconName; active?: boolean; large?: boolean }) {
  const size = props.large ? 22 : 17
  return (
    <Canvas
      style={{ width: size, height: size }}
      draw={(cx) => {
        cx.scale(size / 24, size / 24)
        cx.strokeStyle = token(props.active ? "primary" : "muted-foreground")
        cx.lineWidth = 1.8
        cx.lineJoin = "round"
        cx.lineCap = "round"
        cx.stroke(new Path2D(paths[props.name]))
      }}
    />
  )
}

export function Action(props: {
  label: string
  onPress: () => void
  icon?: IconName
  primary?: boolean
  children?: JSX.Element
  row?: boolean
  selected?: boolean
}) {
  return (
    <Button
      accessibilityLabel={props.label}
      selected={props.selected}
      onPress={() => props.onPress()}
      style={motion()}
      class={
        props.primary
          ? "flex-row items-center justify-center bg-primary hover:opacity-90 active:opacity-75 rounded-xl px-5 h-12 focus-visible:ring-2 focus-visible:ring-ring"
          : props.row
            ? "flex-row items-center gap-3 px-3 py-3 rounded-xl hover:bg-muted active:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
            : "flex-row items-center justify-center gap-2 px-3 min-h-9 rounded-lg hover:bg-muted active:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
      }
      selectedStyle={{ backgroundColor: token("secondary") }}
    >
      {props.icon && <Icon name={props.icon} active={props.selected} />}
      {props.children ?? (
        <Text
          class={
            props.primary
              ? "font-semibold text-primary-foreground"
              : "text-sm font-medium text-foreground"
          }
        >
          {props.label}
        </Text>
      )}
      {props.row && <Icon name="next" />}
    </Button>
  )
}

const icons: IconName[] = ["person", "paper", "chart"]
export function Options(props: {
  items: string[]
  value: number
  onSelect: (index: number) => void
  graph?: boolean
  compact?: boolean
  plain?: boolean
}) {
  return (
    <Tabs
      accessibilityLabel={
        props.plain
          ? props.items[0] === "全部"
            ? "关系类别"
            : "时间粒度"
          : props.graph
            ? "分析视图"
            : "查询类型"
      }
      class={props.graph && !props.compact ? "gap-1" : "flex-row gap-1"}
      orientation={props.graph && !props.compact ? "vertical" : "horizontal"}
    >
      {props.items.map((item, i) => (
        <Tab
          accessibilityLabel={item}
          selected={props.value === i}
          onPress={() => props.onSelect(i)}
          class={
            props.compact
              ? "flex-1 items-center justify-center rounded-lg min-h-12 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              : "flex-row items-center gap-2 px-4 min-h-10 rounded-lg hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          }
          style={motion()}
          selectedStyle={{ backgroundColor: token("secondary") }}
        >
          {!props.plain && !props.compact && (
            <Icon
              name={props.graph && !i ? "chart" : icons[props.graph && i === 1 ? 0 : i]}
              active={props.value === i}
            />
          )}
          <Text
            class={
              props.value === i ? "text-sm font-semibold text-primary" : "text-sm text-muted-foreground"
            }
          >
            {item}
          </Text>
        </Tab>
      ))}
    </Tabs>
  )
}

export function Dot(props: {
  label: string
  count: number
  color: string
  selected: boolean
  onPress: () => void
}) {
  const diameter = () => Math.min(36, 14 + 7 * Math.sqrt(props.count))
  return (
    <Button
      accessibilityLabel={props.label}
      onPress={() => props.onPress()}
      class="items-center justify-center h-12 hover:bg-muted active:opacity-70 focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
      style={motion()}
    >
      <View
        class="items-center justify-center rounded-full"
        style={{
          width: diameter(),
          height: diameter(),
          backgroundColor: props.color,
          borderWidth: props.selected ? 3 : 0,
          borderColor: token("foreground"),
        }}
      >
        <Text class="text-xs font-bold text-card">{props.count}</Text>
      </View>
    </Button>
  )
}

export function AccessKey(props: {
  configured: boolean
  save: (key: string) => void
  close: () => void
}) {
  const draft = signal("")
  const failed = signal(false)
  async function visit() {
    try {
      failed.set(!(await openUrl("https://openalex.org/settings/api")).opened)
    } catch {
      failed.set(true)
    }
  }
  return (
    <View class="gap-2 border border-border p-4 bg-card rounded-2xl">
      <Text class="text-base font-semibold text-foreground">OpenAlex API 密钥</Text>
      <Text class="text-sm text-muted-foreground">
        可选，仅本次运行有效。密钥随检索请求发送给 OpenAlex。
      </Text>
      <Input
        masked
        autoComplete="off"
        testID="apiKey"
        accessibilityLabel="OpenAlex API 密钥"
        value={draft()}
        placeholder={props.configured ? "输入新密钥替换" : "粘贴个人密钥"}
        onChange={(e) => draft.set(e.value)}
        class="h-12 px-3 bg-muted text-foreground rounded-lg focus:border-ring"
      />
      <View class="flex-row flex-wrap items-center gap-2">
        <Action label={failed() ? "无法打开，重试" : "获取密钥"} icon="link" onPress={visit} />
        {props.configured && <Action label="移除密钥" onPress={() => props.save("")} />}
        <View class="flex-1" />
        <Action label="关闭" onPress={() => props.close()} />
        {!!draft().trim() && (
          <Action primary label="应用密钥" onPress={() => props.save(draft().trim())} />
        )}
      </View>
    </View>
  )
}

export function SearchBar(props: {
  value: string
  hint: string
  change: (v: string) => void
  submit: () => void
}) {
  return (
    <View class="flex-row items-center bg-card rounded-2xl border border-border p-2 pl-5 gap-3 focus-within:border-ring">
      <Icon name="search" large />
      <Input
        testID="query"
        accessibilityLabel="检索内容"
        class="flex-1 min-w-0 h-12 text-base text-foreground"
        placeholder={props.hint}
        value={props.value}
        onChange={(e) => props.change(e.value)}
        returnKeyType="search"
        onSubmit={() => props.submit()}
      />
      <Action primary label="搜索" onPress={() => props.submit()} />
    </View>
  )
}
