import { useMemo, useState } from "react"
import { Sparkles } from "lucide-react"
import { AiReview } from "./AiReview"

import { researchPeriods } from "./exploration.mjs"
import { timeline, directionLabel } from "./analysis.mjs"
import { Button, Message } from "./Controls"

const inks = ["steel", "jade", "violet", "copper"]
export function Timeline({
  papers,
  related,
  groups,
  byPaper,
  filter,
  pick,
  t,
  edit,
  interval,
  open,
  base,
  active,
  rpc,
}) {
  const [review, setReview] = useState(false)
  const dates = papers.map((w) => w.publication_year).filter(Boolean)
  const years = Math.max(...dates) - Math.min(...dates)
  const span = interval || (years > 36 ? 5 : years > 21 ? 2 : 1)
  const periods = useMemo(() => researchPeriods(related, byPaper), [related, byPaper])
  const { rows, columns } = useMemo(() => timeline(papers, span, groups), [papers, span, groups])
  const peak = Math.max(1, ...columns.map((col) => col.papers.length))
  const undated = columns.reduce((n, column) => n + column.papers.length, 0) < related.length
  const counts = { source: 0, title: 0, unclassified: 0, ai: 0 }
  for (const work of related) {
    const group = byPaper.get(work)
    counts[group.ai?.has(work) ? "ai" : group.origin]++
  }
  const style = { "--n": Math.max(1, columns.length), "--step": span === 1 ? "38px" : "62px" }
  function select(row, col) {
    const label = [row?.name, col?.label].filter(Boolean).join(" · ")
    const key = JSON.stringify([row?.name, col?.year, span])
    pick(filter?.key === key ? null : { key, label, span, name: row?.name, year: col?.year })
  }

  return (
    <>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2>{t("evolution")}</h2>
          <p className="text-xs text-muted-foreground mt-1">
            {[
              counts.source && t("sourceTopic") + " " + counts.source,
              counts.title && t("titleCluster") + " " + counts.title,
              counts.ai && t("aiClassify") + " " + counts.ai,
              counts.unclassified && t("unclassified") + " " + counts.unclassified,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="wide text-xs text-muted-foreground inline-flex items-center gap-3 mr-1">
            <i className="size-2.5 bg-current rounded-full" />
            {t("size")}
          </span>
          <Button
            variant={review || active ? "secondary" : "outline"}
            size="sm"
            aria-expanded={review}
            onClick={() => setReview(!review)}
          >
            <Sparkles />
            {t(active ? "aiApplied" : "aiClassify")}
          </Button>
          <select
            aria-label={t("period")}
            value={span}
            onChange={(e) => {
              edit({ interval: Number(e.target.value), track: null })
            }}
          >
            {[1, 2, 5].map((v, i) => (
              <option value={v} key={v}>
                {t(["year", "two", "five"][i])}
              </option>
            ))}
          </select>
        </div>
      </div>
      {review && (
        <AiReview
          t={t}
          papers={papers}
          base={base}
          active={active}
          rpc={rpc}
          close={() => setReview(false)}
          onApply={(ai) => {
            edit({ ai, track: filter?.name ? null : filter })
            setReview(false)
          }}
        />
      )}
      {periods.length > 0 && (
        <div className="periods">
          {periods.map(({ years, year, span: length, count, leading, featured }) => (
            <div key={years}>
              <div className="flex gap-2 items-baseline">
                <strong>{years}</strong>
                <small>
                  {count} {t("papers")}
                </small>
              </div>
              <div className="period-topics">
                {leading.map(([group, n]) => (
                  <button
                    key={group.name}
                    title={group.name}
                    aria-pressed={
                      filter?.name === group.name && filter.year === year && filter.span === length
                    }
                    onClick={() => {
                      const key = JSON.stringify([group.name, year, length])
                      pick(
                        filter?.key === key
                          ? null
                          : {
                              name: group.name,
                              label: group.name + " · " + years,
                              year,
                              span: length,
                              key,
                            },
                      )
                    }}
                  >
                    <span className="break-words">{group.name}</span> <b>{n}</b>
                  </button>
                ))}
              </div>
              <button
                className="period-paper"
                onClick={() => open({ paper: featured })}
                title={featured.display_name}
              >
                <small>
                  {t(featured.cited_by_count ? "sampleMost" : "newest")} ·{" "}
                  {featured.publication_year} · {t("by")} {featured.cited_by_count || 0}
                </small>
                <span className="block">{featured.display_name}</span>
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="chart-scroll" key={span}>
        <div className="trail-matrix" style={style}>
          <div className="track years">
            <span className="track-label">
              <strong>{t("publicationCount")}</strong>
              <span>{t("topic")}</span>
              <small>{t("chartTotal")}</small>
            </span>
            {columns.map((c) => (
              <button
                key={c.year}
                disabled={!c.papers.length}
                title={c.label + " · " + c.papers.length + " " + t("parts")}
                aria-label={c.label + " · " + c.papers.length + " " + t("parts")}
                aria-pressed={filter?.year === c.year && !filter.name}
                onClick={() => select(null, c)}
              >
                <span className="year-count">{c.papers.length || ""}</span>
                <span className="year-volume" style={{ height: (38 * c.papers.length) / peak }} />
                <span>{c.label}</span>
              </button>
            ))}
          </div>
          {rows.map((row, k) => {
            const tone = row.origin === "unclassified" ? "muted-foreground" : inks[k % inks.length]
            return (
              <div
                className="track"
                data-dim={!!filter?.name && filter.name !== row.name}
                data-tone={tone}
                key={row.name}
              >
                <button
                  className="track-label"
                  title={directionLabel(row, t)}
                  aria-pressed={filter?.name === row.name && !filter.year}
                  onClick={() => select(row, null)}
                >
                  <i />
                  <span className="block break-words">{row.name}</span>
                  <small>{row.works.length}</small>
                </button>
                {columns.map((col, i) => {
                  const works = row.cells.get(i)
                  const line =
                    i >= row.first && i <= row.last && row.first !== row.last ? (
                      <i
                        style={{
                          left: i === row.first ? "50%" : 0,
                          right: i === row.last ? "50%" : 0,
                        }}
                      />
                    ) : null
                  if (!works)
                    return (
                      <div key={col.year} className="chart-cell">
                        {line}
                      </div>
                    )
                  const size = Math.min(42, 14 + 9 * Math.sqrt(works.length))
                  const label = [row.name, col.label, works.length + " " + t("parts")].join(" · ")
                  const active =
                    filter?.year != null &&
                    col.year < filter.year + filter.span &&
                    col.year + span > filter.year &&
                    (!filter.name || filter.name === row.name)
                  return (
                    <button
                      key={col.year}
                      className="chart-cell"
                      title={label}
                      aria-label={label}
                      aria-pressed={active}
                      onClick={() => select(row, col)}
                    >
                      {line}
                      <span style={{ "--diameter": size + "px" }}>{works.length}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
      {undated && <Message>{t("noYear")}</Message>}
    </>
  )
}
