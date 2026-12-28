import { useMemo } from "react"
import { ArrowUpRight, Search, X } from "lucide-react"
import { Button, Input, Message } from "./Controls"
import { analyzeDirections, shortId } from "../skills/traca/scripts/alex.ts"
import { sourceLink, directionLabel } from "./analysis.mjs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table"
import { SortHead } from "./SortHead"

export function PaperResults({ page, t, open, edit }) {
  const works = useMemo(() => page.hits.map((hit) => hit.paper), [page.hits])
  const unclassified = t("unclassified")
  const directions = useMemo(() => analyzeDirections(works, unclassified), [works, unclassified])
  return (
    <PaperTable
      works={works}
      t={t}
      open={open}
      page={page}
      edit={edit}
      byPaper={directions.byPaper}
      results
    />
  )
}

export function PaperTable({
  works,
  filter,
  clear,
  t,
  open,
  page,
  edit,
  byPaper,
  results = false,
}) {
  const {
    paperQuery: q = "",
    order = results ? "relevance" : page.recent ? "newest" : "most",
    limit = 8,
  } = page
  const list = useMemo(() => {
    const term = q.toLowerCase().trim()
    return works
      .filter(
        (w) =>
          !term ||
          w.display_name?.toLowerCase().includes(term) ||
          w.doi?.toLowerCase().includes(term) ||
          byPaper.get(w)?.name?.toLowerCase().includes(term) ||
          byPaper.get(w)?.ai?.get(w)?.source?.toLowerCase().includes(term) ||
          w.authorships.some((a) => a.author.display_name?.toLowerCase().includes(term)),
      )
      .sort((a, b) => {
        if (order === "relevance") return 0
        if (order === "most" || order === "least")
          return (order === "most" ? 1 : -1) * ((b.cited_by_count || 0) - (a.cited_by_count || 0))
        if (!a.publication_year || !b.publication_year)
          return Number(!!b.publication_year) - Number(!!a.publication_year)
        return (
          (order === "newest" ? -1 : 1) *
          (a.publication_date || String(a.publication_year)).localeCompare(
            b.publication_date || String(b.publication_year),
          )
        )
      })
  }, [works, q, order, byPaper])
  const peakCitations = Math.max(1, ...list.map((w) => w.cited_by_count || 0))
  const byDate = order === "newest" || order === "oldest"
  const sort = (next) => edit({ order: next, limit: 8 })
  return (
    <div className="paper-list">
      {!results && (
        <div className="paper-header">
          <h2>
            {t("publications")} <span>{list.length}</span>
          </h2>
          {filter && (
            <button type="button" className="paper-filter" onClick={clear} title={t("clear")}>
              <span className="break-words">{filter.label}</span>
              <X size={14} />
            </button>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground pointer-events-none" />
            <Input
              type="search"
              aria-label={t("filter")}
              placeholder={t("filter")}
              value={q}
              onChange={(e) => edit({ paperQuery: e.target.value, limit: 8 })}
              className="bg-card shadow-none pl-9"
            />
          </div>
        </div>
      )}
      {!list.length ? (
        <Message>{t("noMatch")}</Message>
      ) : (
        <Table aria-label={t("publications")}>
          <TableHeader>
            <TableRow>
              <SortHead
                className="paper-year"
                current={byDate}
                desc={order === "newest"}
                onSort={() => sort(order === "newest" ? "oldest" : "newest")}
              >
                {t("columnYears")}
              </SortHead>
              <TableHead scope="col">{t("titleAuthors")}</TableHead>
              <TableHead scope="col" className="paper-topic">
                {t("topic")}
              </TableHead>
              <SortHead
                className="paper-cited"
                current={order === "most" || order === "least"}
                desc={order === "most"}
                onSort={() => sort(order === "most" ? "least" : "most")}
              >
                {t("by")}
              </SortHead>
              <TableHead scope="col" className="paper-link">
                {t("link")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.slice(0, limit).map((w) => {
              const group = byPaper.get(w)
              const ai = group.ai?.get(w)
              const topic = directionLabel(group, t, w)
              const authors =
                w.authorships
                  .slice(0, 6)
                  .map((a) => a.author.display_name)
                  .join(", ") + (w.authorships.length > 6 ? " et al." : "")
              const venue = w.venue || w.primary_location?.source?.display_name
              const link = (
                <a href={sourceLink(w)} target="_blank" rel="noopener noreferrer">
                  {w.doi ? "DOI" : "OpenAlex"} <ArrowUpRight size={13} />
                </a>
              )
              return (
                <TableRow key={w.id}>
                  <TableCell className="paper-year">{w.publication_year || "—"}</TableCell>
                  <TableCell className="paper-title">
                    <button
                      type="button"
                      onClick={() => open({ paper: w, entity: w, detail: shortId(w) })}
                    >
                      {w.display_name}
                    </button>
                    {venue && <p className="paper-venue">{venue}</p>}
                    {authors && <p className="text-muted-foreground text-[13px] mt-1">{authors}</p>}
                    <div className="paper-meta">
                      <span>{topic}</span>
                      {link}
                    </div>
                    {ai && <GroupEvidence detail={ai} t={t} />}
                  </TableCell>
                  <TableCell className="paper-topic">
                    <span className="paper-direction">{group.name}</span>
                    {group.origin !== "unclassified" && (
                      <small>
                        {t(
                          ai || group.origin === "ai"
                            ? "aiClassify"
                            : group.origin === "source"
                              ? "sourceTopic"
                              : "titleCluster",
                        )}
                      </small>
                    )}
                  </TableCell>
                  <TableCell className="paper-cited">
                    <i
                      aria-hidden="true"
                      style={{ "--cited": (100 * (w.cited_by_count || 0)) / peakCitations + "%" }}
                    />
                    <span>{t("by")} </span>
                    {w.cited_by_count ?? "—"}
                  </TableCell>
                  <TableCell className="paper-link">{link}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {limit < list.length && (
        <Button
          variant="outline"
          className="mx-auto flex mt-5"
          onClick={() => edit({ limit: limit + 12 })}
        >
          {t("more")} · {limit} / {list.length}
        </Button>
      )}
    </div>
  )
}

function GroupEvidence({ detail, t }) {
  return (
    <div className="text-xs text-muted-foreground mt-1">
      <p>{detail.reason}</p>
      {detail.source && (
        <p>
          {t("sourceTopic")} · {detail.source}
        </p>
      )}
    </div>
  )
}
