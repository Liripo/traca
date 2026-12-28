export { Button } from "./ui/button"
export { Card, CardContent } from "./ui/card"
export { Input } from "./ui/input"
export { Separator } from "./ui/separator"
export { Skeleton } from "./ui/skeleton"

const sources = { openalex: "OpenAlex", crossref: "Crossref", ror: "ROR" }

export function Readout({ count, label }) {
  return (
    <span className="readout">
      <strong>{count}</strong>
      {label}
    </span>
  )
}

export function SourceLabel({ t, source = "openalex" }) {
  return (
    <span
      role="status"
      className="source-label inline-flex items-center gap-1.5 text-muted-foreground text-xs font-normal whitespace-nowrap"
    >
      {t("dataSource")} <strong className="font-semibold">{sources[source]}</strong>
    </span>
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
