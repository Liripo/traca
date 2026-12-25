import { FileText, TrendingUp, UserRound } from "lucide-react"
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs"
export { Button } from "./ui/button"
export { Card, CardContent } from "./ui/card"
export { Input } from "./ui/input"
export { Separator } from "./ui/separator"
export { Skeleton } from "./ui/skeleton"

const icons = {
  entity: UserRound,
  paper: FileText,
  topic: TrendingUp,
  tracks: TrendingUp,
  network: UserRound,
}
export function Switch({ t, labels, value, onChange, vertical = false }) {
  return (
    <Tabs
      orientation={vertical ? "vertical" : "horizontal"}
      value={String(value)}
      onValueChange={(v) => onChange(Number(v))}
      className={vertical ? "side-choice" : "choice"}
    >
      <TabsList aria-label={t(labels[0])}>
        {labels.map((k, i) => {
          const Icon = icons[k]
          return (
            <TabsTrigger key={k} value={String(i)}>
              {Icon && <Icon strokeWidth={1.7} />}
              {t(k)}
            </TabsTrigger>
          )
        })}
      </TabsList>
    </Tabs>
  )
}
export function Message({ children, alert = false }) {
  return (
    <p
      role={alert ? "alert" : "status"}
      className={alert ? "text-sm text-destructive py-3" : "text-sm text-muted-foreground py-3"}
    >
      {children}
    </p>
  )
}
