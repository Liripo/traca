import { useMemo, useState } from "react"
import { ArrowUpRight, Check, Copy, X } from "lucide-react"
import { Button, Card, CardContent, Input, Message } from "./Controls"
import { Timeline, Network } from "./Charts"
import { shortId, groupByDirection, asHit, direction } from "../skills/traca/scripts/alex.ts"
import { sourceLink, citation } from "./analysis.mjs"

// The line illustration uses the same geometry as the original 研迹 profile.
const ribbons = Array.from({ length: 39 }, (_, j) => {
  const points = []
  for (let x = 0; x <= 540; x += 3) {
    const wave = 34 * Math.sin(x / 65 + j * 0.093) - 68 * Math.exp(-(((x - 344 - j * 2) / 73) ** 2))
    points.push(x + "," + (109 + 1.28 * j + wave * Math.sin((Math.PI * x) / 540)).toFixed(2))
  }
  return (
    <polyline
      key={j}
      fill="none"
      stroke={j === 14 ? "#ce813b" : "currentColor"}
      strokeWidth={j === 14 ? 2 : 1}
      opacity={0.24 + 0.013 * j}
      points={points.join(" ")}
    />
  )
})

function Identity({ hit, papers, t }) {
  const years = papers.map((w) => w.publication_year).filter(Boolean)
  const range = years.length ? [...new Set([Math.min(...years), Math.max(...years)])].join(" – ") : "—"
  const id = shortId(hit.entity)
  const affiliations =
    hit.entity.last_known_institutions?.map((i) => i.display_name).filter(Boolean) || []
  const details = affiliations.length
    ? affiliations[0] + (affiliations.length > 1 ? "  +" + (affiliations.length - 1) : "")
    : hit.detail
        .split(/\s+·\s+/)
        .find((p) => p !== id && p !== "学者" && !p.endsWith("篇作品") && !p.startsWith("https:"))
  const name = hit.entity.display_name
  const second = hit.localName && hit.localName !== name
  return (
    <div className="identity">
      <svg viewBox="0 0 540 200" preserveAspectRatio="none" aria-hidden="true">
        {ribbons}
      </svg>
      <div className="relative">
        <h1>
          {second ? hit.localName : name}
          {second && <span title={t("english")}>{name}</span>}
        </h1>
        <div className="byline flex items-center gap-4">
          <span className="truncate" title={affiliations.join(" / ") || hit.detail}>
            {details || id}
          </span>
          <span>·</span>
          <a className="shrink-0" href={sourceLink(hit.entity)} target="_blank" rel="noopener noreferrer">
            OpenAlex <ArrowUpRight size={13} />
          </a>
        </div>
        <div className="stats">
          <span>
            <b>{range}</b>
            {t("years")}
          </span>
          <span>
            <b>{papers.length}</b>
            {t("papers")}
          </span>
          <span>
            <b>{groupByDirection(papers).length}</b>
            {t("directions")}
          </span>
        </div>
      </div>
    </div>
  )
}

export function CopyButton({ work, t }) {
  const [status, setStatus] = useState("")
  async function copy() {
    try {
      await navigator.clipboard.writeText(citation(work))
      setStatus("copied")
    } catch {
      setStatus("failed")
    }
  }
  return (
    <Button variant="ghost" size="sm" title={t("copy")} onClick={copy} onBlur={() => setStatus("")}>
      {status === "copied" ? <Check /> : <Copy />}
      {t(status || "copy")}
    </Button>
  )
}

function Papers({ works, filter, clear, t, open, recent }) {
  const [q, setQ] = useState("")
  const [order, setOrder] = useState(recent ? "newest" : "most")
  const [limit, setLimit] = useState(8)
  const list = useMemo(() => {
    const term = q.toLowerCase().trim()
    return works
      .filter(
        (w) =>
          !term ||
          w.display_name?.toLowerCase().includes(term) ||
          w.authorships.some((a) => a.author.display_name?.toLowerCase().includes(term)),
      )
      .sort((a, b) => {
        if (order === "most") return b.cited_by_count - a.cited_by_count
        return (
          (order === "newest" ? -1 : 1) *
          (a.publication_date || String(a.publication_year)).localeCompare(
            b.publication_date || String(b.publication_year),
          )
        )
      })
  }, [works, q, order])
  return (
    <div className="paper-list">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div className="flex items-center gap-2 flex-wrap">
          <h2>
            {filter?.label || t("all")} · {list.length} {t("papers")}
          </h2>
          {filter && (
            <Button variant="ghost" size="sm" className="text-brand" onClick={clear}>
              {t("clear")}
              <X />
            </Button>
          )}
          {filter?.node && (
            <Button onClick={() => open(asHit(filter.node))} size="sm">
              {t("explore")}
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="search"
            aria-label={t("filter")}
            value={q}
            placeholder={t("filter")}
            onChange={(e) => {
              setQ(e.target.value)
              setLimit(8)
            }}
            className="w-48 bg-card shadow-none"
          />
          <select aria-label={t("papers")} value={order} onChange={(e) => setOrder(e.target.value)}>
            {["most", "newest", "oldest"].map((s) => (
              <option key={s} value={s}>
                {t(s)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {list.length === 0 && <Message>{t("noMatch")}</Message>}
      {list.slice(0, limit).map((w) => (
        <article key={w.id}>
          <strong>{w.publication_year || "—"}</strong>
          <div className="min-w-0 flex-1">
            <button
              className="block text-left text-base font-semibold hover:text-primary"
              onClick={() => open({ paper: w, entity: w, detail: shortId(w) })}
            >
              {w.display_name}
            </button>
            <p className="text-muted-foreground text-[13px] mt-1 line-clamp-2">
              {w.authorships
                .slice(0, 6)
                .map((a) => a.author.display_name)
                .join(", ")}
              {w.authorships.length > 6 ? " et al." : ""}
            </p>
            <p className="text-primary text-xs mt-2">{direction(w)}</p>
          </div>
          <aside className="text-right">
            <b>{w.cited_by_count}</b>
            <div className="text-xs text-muted-foreground">{t("by")}</div>
            <a className="mt-2" href={sourceLink(w)} target="_blank" rel="noopener noreferrer">
              {w.doi ? "DOI" : "OpenAlex"} <ArrowUpRight size={13} />
            </a>
          </aside>
        </article>
      ))}
      {limit < list.length && (
        <Button variant="outline" className="mx-auto flex mt-5" onClick={() => setLimit(limit + 12)}>
          {t("more")}
        </Button>
      )}
    </div>
  )
}

export function Profile({ page, t, open, update, view }) {
  const { hit, papers, total, recent } = page
  const [filter, setFilter] = useState(null)
  const Chart = view ? Network : Timeline
  const description =
    t("title") === "研迹"
      ? "OpenAlex 共 " +
        total.toLocaleString() +
        " 篇，展示其中" +
        t(recent ? "latest" : "top") +
        "的 " +
        papers.length +
        " 篇。"
      : "Showing the " +
        papers.length +
        " " +
        t(recent ? "latest" : "top") +
        " of " +
        total.toLocaleString() +
        " papers on OpenAlex."
  return (
    <>
      <Identity hit={hit} papers={papers} t={t} />
      <Card className="chart-card">
        <CardContent>
          {view === 1 && <h2 className="mb-3">{t("network")}</h2>}
          {papers.length ? (
            <Chart center={hit.entity} papers={papers} t={t} filter={filter} pick={setFilter} />
          ) : (
            <Message>{t("noPapers")}</Message>
          )}
          <div className="scope-note">
            <strong>{t("range")}</strong>
            {description} {t(view ? "notWork" : "quick")}{" "}
            {papers.some((w) => w.is_authors_truncated) && t("truncated")}
            <Button
              className="text-primary ml-1"
              variant="link"
              size="sm"
              onClick={() => update(hit, !recent, view)}
            >
              {t(recent ? "cited" : "recent")}
            </Button>
          </div>
        </CardContent>
      </Card>
      <Papers
        key={filter?.key || "all"}
        works={filter?.papers || papers}
        filter={filter}
        clear={() => setFilter(null)}
        t={t}
        open={open}
        recent={recent}
      />
    </>
  )
}
