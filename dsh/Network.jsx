import { useLayoutEffect, useMemo, useRef, useState } from "react"
import {
  ArrowDown,
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ChevronRight,
  Focus,
  ListFilter,
  GraduationCap,
  Maximize2,
  Minimize2,
  Pin,
  Search,
  UserRound,
  X,
} from "lucide-react"
import { asHit, category } from "../skills/traca/scripts/alex.ts"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table"
import { SortHead } from "./SortHead"
import { Button, Input, Message } from "./Controls"
import {
  annualActivity,
  featuredPaper,
  filterNetwork,
  matchingNodes,
  paperCountRange,
  defaultMinimum,
  sortedNodes,
  networkPage,
  pageSize,
  yearsOf,
  yearRange,
} from "./exploration.mjs"
import { RelationGraph, isAuthor, nodeTones } from "./RelationGraph"

const types = [1, 2, 3]
const titles = ["", "people", "schools", "companies"]
const icons = [null, UserRound, GraduationCap, Building2]

function NetworkLegend({ counts, available, visible, change, t }) {
  const showing = visible.filter((type) => available.has(type))
  return (
    <div className="network-legend" role="group" aria-label={t("nodeLegend")}>
      {types.map((type) => {
        const count = counts[type]
        const name = t(titles[type])
        const enabled = showing.includes(type)
        const solo = enabled && showing.length === 1
        const action = solo ? t("showAllNodes") : t("onlyNodes").replace("{type}", name)
        return (
          <div className="legend-item" key={type} data-tone={nodeTones[type]}>
            <button
              type="button"
              aria-pressed={enabled}
              disabled={!available.has(type)}
              title={
                available.has(type)
                  ? t(enabled ? "hideNodes" : "showNodes").replace("{type}", name)
                  : t("noRelations")
              }
              onClick={() =>
                change(types.filter((k) => (k === type ? !enabled : visible.includes(k))))
              }
            >
              {name}
              <b>{count}</b>
            </button>
            {available.has(type) && available.size > 1 && (
              <button
                className="legend-only"
                type="button"
                title={action}
                aria-label={action}
                onClick={() => change(solo ? types : [type])}
              >
                <span>{t(solo ? "all" : "only")}</span>
                {solo ? <ListFilter size={13} /> : <Focus size={13} />}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function NodeMinimum({ value, peak, change, t }) {
  const max = Math.max(defaultMinimum, peak, value)
  const description = t("atLeastPapers").replace("{count}", value)
  return (
    <label className="node-minimum" title={description}>
      <span>{t("graphMinimum")}</span>
      <input
        type="range"
        min={1}
        max={max}
        step={1}
        aria-label={t("minimumPapers")}
        aria-valuetext={description}
        style={{ "--fill": (100 * (value - 1)) / (max - 1) + "%" }}
        value={value}
        onChange={(event) => change(Number(event.target.value))}
      />
    </label>
  )
}

function CountFilter({ links, value, change, t }) {
  const exact = typeof value === "number"
  const range = value != null && !exact
  const invalid = !paperCountRange(value)
  const options = useMemo(() => {
    const sizes = new Set(links.map(({ papers }) => papers.length))
    // Keep the choice visible if a timeline filter removes the last match.
    if (exact) sizes.add(value)
    return [...sizes].sort((a, b) => a - b)
  }, [links, exact, value])
  return (
    <div className="count-filter" role="group" aria-label={t("filterPapers")}>
      <label className="count-select" data-active={value != null}>
        <ListFilter size={16} aria-hidden="true" />
        <select
          aria-label={t("filterPapers")}
          value={range ? "range" : (value ?? "")}
          onChange={(e) => {
            const next = e.target.value
            change(next === "range" ? { min: "", max: "" } : next ? Number(next) : null)
          }}
        >
          <option value="">{t("allCounts")}</option>
          <option value="range">{t("customCount")}</option>
          {options.map((count) => (
            <option value={count} key={count}>
              {count === 1 ? t("onePaper") : t("exactCount").replace("{count}", count)}
            </option>
          ))}
        </select>
        <ChevronDown size={14} aria-hidden="true" />
      </label>
      {range && (
        <div className="count-range">
          {["min", "max"].map((key) => {
            const label = t(key === "min" ? "countFrom" : "countTo")
            return (
              <Input
                key={key}
                type="text"
                inputMode="numeric"
                value={value[key]}
                aria-label={label}
                aria-invalid={invalid}
                placeholder={label}
                onChange={(e) => change({ ...value, [key]: e.target.value.trim() })}
              />
            )
          })}
        </div>
      )}
      {value != null && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("clear")}
          title={t("clear")}
          onClick={() => change(null)}
        >
          <X />
        </Button>
      )}
    </div>
  )
}

function Activity({ edge, years, peak }) {
  const counts = new Map()
  for (const paper of edge.papers) {
    const y = paper.publication_year
    if (y) counts.set(y, (counts.get(y) || 0) + 1)
  }
  if (!years.length) return null
  const last = years.at(-1)
  const step = 56 / Math.max(1, last - years[0])
  return (
    <svg viewBox="0 0 64 24" aria-hidden="true">
      <path d="M0 23H64" stroke="currentColor" opacity="0.4" strokeWidth="0.6" />
      {years.map((year) => {
        const n = counts.get(year)
        if (!n) return null
        const x = 60 - (last - year) * step
        const y = 23 - (19 * Math.log1p(n)) / Math.log1p(peak)
        return (
          <g key={year}>
            <title>
              {year} · {n}
            </title>
            <line
              x1={x}
              x2={x}
              y1={23}
              y2={y}
              stroke="currentColor"
              strokeWidth={Math.max(1.25, Math.min(3, step * 0.48))}
              strokeLinecap="round"
              opacity={year === last ? 1 : 0.8}
            />
            {year === last && <circle cx={x} cy={y} r={3.3} fill="currentColor" />}
          </g>
        )
      })}
    </svg>
  )
}

function RelationTable({
  matches,
  shown,
  start,
  active,
  selected,
  years,
  peak,
  sort,
  desc,
  changeSort,
  pageTo,
  preview,
  choose,
  t,
}) {
  function heading(key, label) {
    return (
      <SortHead current={sort === key} desc={desc} onSort={() => changeSort(key)}>
        {t(label)}
      </SortHead>
    )
  }
  const end = Math.min(matches.length, start + pageSize)
  const extra = shown.length - (end - start)
  const table = useRef(null)
  useLayoutEffect(() => {
    table.current.querySelector('[data-slot="table-container"]').scrollTop = 0
  }, [start, sort, desc])
  useLayoutEffect(() => {
    const box = table.current.querySelector('[data-slot="table-container"]')
    const row = box.querySelector('tbody [data-active="true"]')
    if (!row) return
    const bounds = box.getBoundingClientRect()
    const cell = row.getBoundingClientRect()
    const top = bounds.top + box.querySelector("thead").offsetHeight
    if (cell.bottom > bounds.bottom) box.scrollTop += cell.bottom - bounds.bottom
    else if (cell.top < top) box.scrollTop -= top - cell.top
  }, [active, shown])
  return (
    <div className="relation-table" data-rows={shown.length} ref={table}>
      <Table aria-label={t("relationList")}>
        <TableHeader>
          <TableRow>
            {heading("name", "nodeName")}
            {heading("years", "columnYears")}
            <TableHead className="year-bars" scope="col" title={yearRange(years)}>
              {t("activity")}
            </TableHead>
            {heading("count", "columnCount")}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((edge, index) => {
            const pinned = index >= end - start
            const { node, papers } = edge
            const type = category(node)
            const Icon = icons[type]
            const range = yearRange(yearsOf(papers))
            const label = [
              node.display_name,
              t(titles[type]),
              range,
              papers.length + " " + t("parts"),
              node.orcid,
              pinned && t("pinned"),
            ]
              .filter(Boolean)
              .join(" · ")
            return (
              <TableRow
                key={node.id}
                title={label}
                data-tone={nodeTones[type]}
                data-selected={selected === edge}
                data-active={active === edge}
                data-pinned={pinned}
                onClick={() => choose(edge)}
                onMouseEnter={() => preview(edge)}
                onMouseLeave={() => preview(null)}
                onFocus={() => preview(edge)}
                onBlur={() => preview(null)}
              >
                <TableCell>
                  <button type="button" aria-label={label} aria-pressed={selected === edge}>
                    <Icon size={15} />
                    <span className="break-words">{node.display_name}</span>
                  </button>
                </TableCell>
                <TableCell>{range}</TableCell>
                <TableCell className="year-bars">
                  <Activity edge={edge} years={years} peak={peak} />
                </TableCell>
                <TableCell>
                  {pinned && <Pin className="row-pin" size={12} aria-label={t("pinned")} />}
                  <b>{papers.length}</b>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      <div className="table-footer">
        <span>
          {start + 1}–{end} / {matches.length}
          {extra > 0 && (
            <span className="inline-flex gap-1 items-center ml-3" title={t("pinned")}>
              <Pin size={12} />
              {extra}
            </span>
          )}
        </span>
        <button
          type="button"
          title={t("previousPage")}
          aria-label={t("previousPage")}
          disabled={!start}
          onClick={() => pageTo(start - pageSize)}
        >
          <ChevronLeft />
        </button>
        <button
          type="button"
          title={t("nextPage")}
          aria-label={t("nextPage")}
          disabled={end >= matches.length}
          onClick={() => pageTo(end)}
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}

function Connection({ edge, center, byPaper, clear, explore, open, t, jump }) {
  const { node, papers } = edge
  const paper = featuredPaper(papers)
  const topics = new Map()
  for (const work of papers) {
    const topic = byPaper.get(work)
    if (topic && topic.origin !== "unclassified")
      topics.set(topic.name, (topics.get(topic.name) || 0) + 1)
  }
  const leading = [...topics].sort((a, b) => b[1] - a[1]).slice(0, 2)
  return (
    <div className="connection" aria-live="polite">
      <div>
        <div className="text-xs text-muted-foreground">
          {t(isAuthor(center) && isAuthor(node) ? "jointPapers" : "linkedPapers")} · {papers.length}{" "}
          · {yearRange(yearsOf(papers))}
        </div>
        <h3 title={[node.display_name, node.orcid].filter(Boolean).join(" · ")}>
          {node.display_name}
          {node.orcid && (
            <span className="text-muted-foreground font-normal text-xs ml-2">
              ORCID {node.orcid.split("/").pop()}
            </span>
          )}
        </h3>
        {leading.length > 0 && (
          <p className="text-sm mt-1">
            {leading.map(([name, n]) => name + " (" + n + ")").join(" · ")}
          </p>
        )}
      </div>
      <button
        className="connection-paper"
        onClick={() => open({ paper })}
        title={paper.display_name}
      >
        <span>
          {t(
            paper.cited_by_count ? "sampleMost" : paper.publication_year ? "newest" : "samplePaper",
          )}{" "}
          · {paper.publication_year || "—"} · {t("by")} {paper.cited_by_count || 0}
        </span>
        <strong>{paper.display_name}</strong>
      </button>
      <div className="flex gap-2 flex-wrap">
        <Button size="sm" onClick={() => jump("timeline")}>
          {t("tracks")}
          <ArrowDown />
        </Button>
        <Button size="sm" variant="outline" onClick={() => explore(asHit(node))}>
          {t("explore")}
          <ArrowUpRight />
        </Button>
      </div>
      <Button
        className="clear-node"
        size="icon-sm"
        variant="ghost"
        aria-label={t("clearNode")}
        onClick={clear}
      >
        <X />
      </Button>
    </div>
  )
}

export function Network({
  center,
  sampleSize,
  links,
  selected,
  select,
  t,
  byPaper,
  open,
  page,
  edit,
  jump,
  expand,
  expanded,
}) {
  const {
    nodeTypes = types,
    nodeQuery = "",
    nodeSort = "count",
    nodeDesc = true,
    nodeOffset = 0,
    nodeMinimum = defaultMinimum,
    nodeCount = null,
    graphCollapsed = false,
  } = page
  const [hover, setHover] = useState(null)
  const { graph, counts, totals, available } = useMemo(
    () => filterNetwork(links, nodeTypes, nodeMinimum, selected),
    [links, nodeTypes, nodeMinimum, selected],
  )
  const matches = useMemo(
    () => sortedNodes(matchingNodes(links, nodeTypes, nodeQuery, nodeCount), nodeSort, nodeDesc),
    [links, nodeTypes, nodeQuery, nodeCount, nodeSort, nodeDesc],
  )
  const { shown, start } = useMemo(
    () => networkPage(matches, nodeTypes, selected, nodeOffset),
    [matches, nodeTypes, selected, nodeOffset],
  )
  const activity = useMemo(() => annualActivity(links), [links])
  const allHidden = links.length > 0 && !nodeTypes.some((type) => available.has(type))
  const peak = links[0]?.papers.length || 1
  const active = hover || selected
  const rows =
    active && !shown.includes(active) && matches.includes(active) ? [...shown, active] : shown
  function update(changes) {
    setHover(null)
    edit({ nodeOffset: 0, ...changes })
  }
  function setMinimum(nodeMinimum) {
    setHover(null)
    edit({ nodeMinimum })
  }
  function filterTable(filters) {
    update({ ...filters, ...(selected && { nodeId: null, paperQuery: "", limit: 8 }) })
  }
  function showTypes(enabled) {
    update({
      nodeTypes: enabled,
      ...(selected && !enabled.includes(category(selected.node))
        ? { nodeId: null, paperQuery: "", limit: 8 }
        : {}),
    })
  }
  function choose(edge) {
    setHover(null)
    const index = edge && !shown.includes(edge) ? matches.indexOf(edge) : -1
    select(edge, index >= 0 ? index - (index % pageSize) : undefined)
  }
  const legend = (
    <NetworkLegend
      counts={graphCollapsed ? totals : counts}
      available={available}
      visible={nodeTypes}
      change={showTypes}
      t={t}
    />
  )
  return (
    <section
      className="relations"
      aria-label={t("network")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.target.tagName !== "INPUT") {
          setHover(null)
          if (expanded) expand()
          else if (selected) select(null)
        }
      }}
    >
      <div className="network-layout" onMouseLeave={() => setHover(null)}>
        <div className="network-header">
          <h2>{t("network")}</h2>
          {!!links.length &&
            (graphCollapsed ? (
              legend
            ) : (
              <NodeMinimum value={nodeMinimum} peak={peak} change={setMinimum} t={t} />
            ))}
          <div className="graph-actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="toggle-graph"
              aria-expanded={!graphCollapsed}
              onClick={() => {
                setHover(null)
                edit({ graphCollapsed: !graphCollapsed, expanded: false })
              }}
            >
              {graphCollapsed ? <ChevronDown /> : <ChevronUp />}
              {t(graphCollapsed ? "showGraph" : "hideGraph")}
            </Button>
            {!graphCollapsed && (
              <Button
                size="icon"
                variant="outline"
                className="expand-graph"
                aria-pressed={expanded}
                onClick={expand}
                title={t(expanded ? "exitFocus" : "focusGraph")}
                aria-label={t(expanded ? "exitFocus" : "focusGraph")}
              >
                {expanded ? <Minimize2 /> : <Maximize2 />}
              </Button>
            )}
          </div>
        </div>
        <div className="graph-panel" hidden={graphCollapsed}>
          {graph.length ? (
            <RelationGraph
              key={JSON.stringify([nodeTypes, nodeMinimum, page.track?.key])}
              shown={graph}
              center={center}
              sampleSize={sampleSize}
              selected={selected}
              hover={graph.includes(hover) ? hover : null}
              preview={setHover}
              choose={choose}
              peak={peak}
              t={t}
              legend={graphCollapsed ? null : legend}
            />
          ) : (
            <div className="network-graph">
              <div className="network-empty">
                <Message>
                  {!links.length
                    ? t("noRelations")
                    : allHidden
                      ? t("hiddenNodes")
                      : t("belowMinimum").replace("{count}", nodeMinimum)}
                </Message>
                {!!links.length && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => (allHidden ? showTypes(types) : setMinimum(1))}
                  >
                    {t(allHidden ? "showAllNodes" : "includeSingles")}
                  </Button>
                )}
              </div>
              {!!links.length && !graphCollapsed && <div className="graph-tools">{legend}</div>}
            </div>
          )}
        </div>
        {selected && (
          <Connection
            edge={selected}
            center={center}
            byPaper={byPaper}
            clear={() => choose(null)}
            open={open}
            explore={open}
            t={t}
            jump={jump}
          />
        )}
        <div className="network-header table-controls">
          <h3>{t("relationList")}</h3>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground pointer-events-none" />
            <Input
              type="search"
              className="pl-9 shadow-none"
              aria-label={t("findNode")}
              placeholder={t("findNode")}
              value={nodeQuery}
              onChange={(e) => filterTable({ nodeQuery: e.target.value })}
            />
          </div>
          <CountFilter
            t={t}
            links={links}
            value={nodeCount}
            change={(nodeCount) => filterTable({ nodeCount })}
          />
        </div>
        {matches.length ? (
          <RelationTable
            matches={matches}
            shown={rows}
            start={start}
            active={active}
            selected={selected}
            years={activity.years}
            peak={activity.peak}
            sort={nodeSort}
            desc={nodeDesc}
            changeSort={(key) =>
              update({ nodeSort: key, nodeDesc: key === nodeSort ? !nodeDesc : key !== "name" })
            }
            pageTo={(nodeOffset) => update({ nodeOffset })}
            preview={setHover}
            choose={choose}
            t={t}
          />
        ) : (
          <div className="network-empty">
            <Message>
              {t(
                !paperCountRange(nodeCount)
                  ? "badCountRange"
                  : allHidden
                    ? "hiddenNodes"
                    : "noMatch",
              )}
            </Message>
            {(nodeQuery || nodeCount != null) && !allHidden && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => filterTable({ nodeQuery: "", nodeCount: null })}
              >
                {t(nodeCount != null ? "resetFilters" : "clearNodeSearch")}
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
