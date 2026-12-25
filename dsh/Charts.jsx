import { useMemo, useState } from "react"

import { relations, category } from "../skills/traca/scripts/alex.ts"
import { timeline } from "./analysis.mjs"
import { Button, Switch, Message } from "./Controls"

const inks = [1, 2, 4, 3, 5, 6, 7, 8, 9, 10].map((i) => "var(--traca-chart-" + i + ")")
const modes = ["all", "people", "schools", "companies"]

const colors = new Map([
  ["图像处理", "#217b70"],
  ["检索与编码", "#487db6"],
  ["网络架构与训练", "#987c23"],
  ["检测与分割", "#ce743b"],
  ["自监督与预训练", "#785ebb"],
  ["视频与三维视觉", "#3988a2"],
  ["其他研究", "#75828c"],
  ["生成模型", "#bd5377"],
  ["视觉识别与数据集", "#557c47"],
])
const palette = [...colors.values(), "#a45636", "#675d98"]

export function Timeline({ papers, filter, pick, t }) {
  const [span, setSpan] = useState(() => {
    const dates = papers.map((w) => w.publication_year).filter(Boolean)
    const years = Math.max(...dates) - Math.min(...dates)
    return years > 36 ? 5 : years > 21 ? 2 : 1
  })
  const { rows, columns, undated } = useMemo(() => timeline(papers, span), [papers, span])
  const style = { "--n": Math.max(1, columns.length), "--step": span === 1 ? "38px" : "62px" }
  function select(row, col, works) {
    const label = [row?.name, col?.label].filter(Boolean).join(" · ")
    const key = JSON.stringify([row?.name, col?.year, span])
    pick(filter?.key === key ? null : { key, label, papers: works, name: row?.name, year: col?.year })
  }

  return (
    <>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2>{t("evolution")}</h2>
        <div className="flex items-center gap-2">
          <span className="wide text-xs text-muted-foreground inline-flex items-center gap-3 mr-1">
            <i className="size-2.5 bg-current rounded-full" />
            {t("size")}
          </span>
          <select
            aria-label={t("period")}
            value={span}
            onChange={(e) => {
              setSpan(Number(e.target.value))
              pick(null)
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
      <div className="chart-scroll" key={span}>
        <div className="trail-matrix" style={style}>
          <div className="track years">
            <span className="track-label" aria-label={t("topic")} />
            {columns.map((c) => (
              <button
                key={c.year}
                disabled={!c.papers.length}
                aria-pressed={filter?.year === c.year && !filter.name}
                onClick={() => select(null, c, c.papers)}
              >
                {c.label}
              </button>
            ))}
          </div>
          {rows.map((row, k) => {
            const ink = colors.get(row.name) || palette[k % palette.length]
            return (
              <div
                className="track"
                data-dim={!!filter?.name && filter.name !== row.name}
                style={{ "--ink": ink }}
                key={row.name}
              >
                <button
                  className="track-label"
                  title={row.name}
                  aria-pressed={filter?.name === row.name && !filter.year}
                  onClick={() => select(row, null, row.works)}
                >
                  <i />
                  <span className="line-clamp-2 break-words">{row.name}</span>
                  <small>{row.works.length}</small>
                </button>
                {columns.map((col, i) => {
                  const works = row.cells.get(i)
                  const line =
                    i >= row.first && i <= row.last && row.first !== row.last ? (
                      <i
                        style={{ left: i === row.first ? "50%" : 0, right: i === row.last ? "50%" : 0 }}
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
                  const active = filter?.year === col.year && (!filter.name || filter.name === row.name)
                  return (
                    <button
                      key={col.year}
                      className="chart-cell"
                      title={label}
                      aria-label={label}
                      aria-pressed={active}
                      onClick={() => select(row, col, works)}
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

export function Network({ papers, center, filter, pick, t }) {
  const [mode, setMode] = useState(0)
  const [limit, setLimit] = useState(10)
  const [zoom, setZoom] = useState(1)
  const links = useMemo(() => relations(papers, center, mode), [papers, center, mode])
  const shown = links.slice(0, 10)
  if (!mode)
    for (const k of [1, 2, 3]) {
      if (!shown.some((e) => category(e.node) === k)) {
        const first = links.find((e) => category(e.node) === k)
        if (first) shown.push(first)
      }
    }
  if (filter?.node) {
    const index = shown.findIndex((edge) => edge.node.id === filter.node.id)
    if (index < 0) shown.push(filter)
  }
  const rows = Math.ceil(shown.length / 2)
  const dy = Math.min(15, 76 / Math.max(rows - 1, 1))
  const color = (edge) => inks[[0, 1, 0, 3][category(edge.node)]]
  const select = (edge) =>
    pick(
      filter?.key === edge.node.id ? null : { ...edge, key: edge.node.id, label: edge.node.display_name },
    )
  const x = (i) => 50 + (i % 2 ? 1 : -1) * 26 * Math.min(zoom, 1)
  const y = (i) => 50 + (Math.floor(i / 2) - (rows - 1) / 2) * dy * Math.min(zoom, 1)
  return (
    <>
      <Switch
        t={t}
        labels={modes}
        value={mode}
        onChange={(n) => {
          setMode(n)
          setLimit(10)
          setZoom(1)
          pick(null)
        }}
      />
      <p className="text-sm text-muted-foreground my-3" title={t("notWork")}>
        {t("relationHint")}
      </p>
      {!shown.length ? (
        <Message>{t("noRelations")}</Message>
      ) : (
        <>
          <div className="relative overflow-auto h-[390px]">
            <div
              className="relative min-w-[440px]"
              style={{ width: Math.max(100, zoom * 100) + "%", height: Math.max(100, zoom * 100) + "%" }}
            >
              <svg className="absolute inset-0 size-full pointer-events-none" aria-hidden="true">
                {shown.map((edge, i) => (
                  <line
                    key={edge.node.id}
                    x1="50%"
                    y1="50%"
                    x2={x(i) + "%"}
                    y2={y(i) + "%"}
                    stroke={edge.node.id === filter?.key ? color(edge) : "var(--traca-muted-foreground)"}
                    strokeWidth={1 + Math.log(edge.papers.length)}
                    opacity={edge.node.id === filter?.key ? 1 : 0.46}
                  />
                ))}
              </svg>
              <div
                className="network-row"
                style={{ left: "50%", top: "50%" }}
                title={center.display_name}
              >
                <i className="size-9 bg-foreground" />
                <span className="name mt-1">
                  {center.display_name.slice(0, 26)}
                  {center.display_name.length > 26 ? "…" : ""}
                </span>
              </div>
              {shown.map((edge, i) => {
                const d = Math.min(32, Math.round(12 + Math.sqrt(edge.papers.length) * 2.5))
                return (
                  <button
                    key={edge.node.id}
                    className={"network-row" + (edge.node.id === filter?.key ? " selected" : "")}
                    title={edge.node.display_name + " · " + edge.papers.length}
                    aria-pressed={filter?.key === edge.node.id}
                    style={{ top: y(i) + "%", left: x(i) + "%" }}
                    onClick={() => select(edge)}
                  >
                    <i style={{ background: color(edge), width: d, height: d }} />
                    <span className="name">
                      {edge.node.display_name
                        .replace(/ \([^()]+\)$/, "")
                        .replace("University", "Univ.")
                        .replace("Institute of Technology", "Inst. of Tech.")}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 items-center text-xs text-muted-foreground my-3">
            {modes.slice(1).map((name, i) => (
              <span className="inline-flex items-center gap-1" key={name}>
                <i className="size-2 rounded-full" style={{ background: inks[[1, 0, 3][i]] }} />
                {t(name)}
              </span>
            ))}
            <div className="flex ml-auto text-foreground">
              <Button size="sm" variant="ghost" onClick={() => setZoom(Math.max(0.65, zoom - 0.15))}>
                {t("zoomOut")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setZoom(Math.min(1.18, zoom + 0.1))}>
                {t("zoomIn")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setZoom(1)}>
                {t("fit")}
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {links.slice(0, limit).map((edge) => (
              <Button
                key={edge.node.id}
                className="max-w-full"
                variant={filter?.key === edge.node.id ? "secondary" : "ghost"}
                onClick={() => select(edge)}
              >
                <i className="size-2 shrink-0 rounded-full" style={{ background: color(edge) }} />
                <span className="truncate">{edge.node.display_name}</span> · {edge.papers.length}
              </Button>
            ))}
            {links.length > limit && (
              <Button variant="outline" onClick={() => setLimit(limit + 20)}>
                {t("more")}
              </Button>
            )}
          </div>
        </>
      )}
    </>
  )
}
