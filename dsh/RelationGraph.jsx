import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { drag } from "d3-drag"
import { select as d3Select } from "d3-selection"
import { curveBasis, line } from "d3-shape"
import { zoom, zoomIdentity } from "d3-zoom"
import { Minus, Plus, Scan } from "lucide-react"
import { category, shortId } from "../skills/traca/scripts/alex.ts"
import { networkLayout, nodeDiameter, sharedPapers, yearRange, yearsOf } from "./exploration.mjs"
import { denseLayout, placeLabels } from "./dense-layout.mjs"

export const nodeTones = ["", "steel", "jade", "ochre"]
export const isAuthor = (node) => node.kind === "author" || /^A\d+$/.test(shortId(node))
const curve = line().curve(curveBasis)
const clamp = (x, margin) => Math.min(100 - margin, Math.max(margin, x))

function branch({ x, y }) {
  const bend = 50 + (x - 50) * 0.6
  return `M50 50 C${bend} 50 ${bend} ${y} ${x} ${y}`
}

function crossLink(a, b) {
  const x = (a.x + b.x) / 2
  const y = (a.y + b.y) / 2
  // Bend opposite-side links away from the center's label.
  const across = (a.x - 50) * (b.x - 50) < 0
  return curve([
    [a.x, a.y],
    [across ? x : (x + 50) / 2, across ? (y < 50 ? 4 : 96) : y],
    [b.x, b.y],
  ])
}

export function RelationGraph({
  shown,
  center,
  sampleSize,
  selected,
  hover,
  preview,
  choose,
  peak,
  t,
  legend,
}) {
  const frame = useRef(null)
  const layer = useRef(null)
  const controls = useRef(null)
  const dense = shown.length > 8
  const [view, setView] = useState(zoomIdentity)
  const scale = view.k
  const maxScale = dense ? 12 : 2.5
  const [size, setSize] = useState({ width: 600, height: 400 })
  useLayoutEffect(() => {
    if (!dense) return
    const frameBox = frame.current
    const measure = () => {
      const width = frameBox.clientWidth,
        height = frameBox.clientHeight
      if (width && height)
        setSize((old) => (old.width === width && old.height === height ? old : { width, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(frameBox)
    return () => observer.disconnect()
  }, [dense])
  const names = useMemo(() => {
    if (!dense) return []
    const ctx = document.createElement("canvas").getContext("2d")
    ctx.font = '500 12px "Helvetica Neue", Helvetica, "PingFang SC", sans-serif'
    return shown.map(({ node }) => ({
      width: Math.min(145, Math.ceil(ctx.measureText(node.display_name).width) + 9),
    }))
  }, [shown, dense])
  const titles = useMemo(
    () =>
      shown.map((edge) =>
        [
          edge.node.display_name,
          edge.papers.length + " " + t("parts"),
          yearRange(yearsOf(edge.papers)),
          edge.node.orcid,
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    [shown, t],
  )
  const [moved, setMoved] = useState({})
  const [dragging, setDragging] = useState(null)
  const layout = useMemo(
    () => (dense ? denseLayout(shown, size.width, size.height) : networkLayout(shown.length)),
    [shown, dense, size],
  )
  const points = useMemo(
    () =>
      shown.map((e, i) => {
        const point = layout.points[i]
        return moved[e.node.id] ? { ...point, ...moved[e.node.id] } : point
      }),
    [shown, layout, moved],
  )
  const labels = useMemo(
    () => (dense ? placeLabels(points, names, size.width, size.height, view) : []),
    [points, dense, names, size, view],
  )
  const spokes = useMemo(
    () => (dense ? points.map((p) => "M50 50L" + p.x + " " + p.y).join("") : ""),
    [dense, points],
  )
  const active = dragging || hover || selected
  const from = shown.indexOf(active)
  const focus = dense && points[from]
  const fx = focus && view.x + (focus.x * size.width * scale) / 100
  const fy = focus && view.y + (focus.y * size.height * scale) / 100
  // Anchor labels to the same percentages as the nodes while the panel resizes.
  const screenX = (i) => `calc(${points[i].x * scale}% + ${view.x}px)`
  const screenY = (i) => `calc(${points[i].y * scale}% + ${view.y}px)`
  const offset = focus && Math.min(size.height / 6, (focus.size * scale) / 2 + 8)
  // A short label needs 50px above the dot. Avoid flipping it over the
  // center of the graph in shorter desktop windows.
  const clearance = focus && offset + (names[from].width < 145 ? 51 : 88)
  const below = focus && (fy < clearance || (fy > size.height / 2 && fy < size.height - clearance))
  const shared = useMemo(() => sharedPapers(shown, active), [shown, active])
  useLayoutEffect(() => {
    const host = d3Select(frame.current)
    const scene = layer.current
    const navigate = zoom()
      .scaleExtent([0.7, maxScale])
      .clickDistance(4)
      .filter((e) =>
        e.type === "wheel"
          ? e.ctrlKey || e.metaKey
          : !e.button && !e.target.closest(".network-node"),
      )
      .on("zoom", ({ transform }) => {
        const { x, y, k } = transform
        scene.style.transform = "translate(" + x + "px," + y + "px) scale(" + k + ")"
        setView(transform)
      })
    host.call(navigate).on("dblclick.zoom", null)
    controls.current = (factor, resetPositions = true) => {
      if (factor) {
        const target =
          dense &&
          (scene.querySelector('[aria-pressed="true"]') ||
            scene.querySelector('[data-active="true"]') ||
            scene.querySelector(".network-node"))
        if (target) {
          // Scale about the selected point instead of the empty center.
          const frameBox = frame.current.getBoundingClientRect()
          const dot = target.getBoundingClientRect()
          const pivot = [
            dot.left + dot.width / 2 - frameBox.left,
            dot.top + dot.height / 2 - frameBox.top,
          ]
          const visible =
            pivot[0] >= 0 &&
            pivot[0] <= frameBox.width &&
            pivot[1] >= 0 &&
            pivot[1] <= frameBox.height
          host.call(navigate.scaleBy, factor, visible ? pivot : undefined)
        } else host.call(navigate.scaleBy, factor)
      } else {
        host.call(navigate.transform, zoomIdentity)
        if (resetPositions) setMoved({})
      }
    }
    return () => {
      host.on(".zoom", null)
    }
  }, [maxScale, dense])

  function reveal(dot) {
    if (!dot) return
    const a = frame.current.getBoundingClientRect(),
      b = dot.getBoundingClientRect()
    if (b.left < a.left || b.right > a.right || b.top < a.top || b.bottom > a.bottom)
      controls.current(0, false)
  }

  useLayoutEffect(() => {
    if (selected && dense) reveal(layer.current.querySelector('[aria-pressed="true"]'))
  }, [selected, dense])

  useLayoutEffect(() => {
    const scene = layer.current
    const nodes = d3Select(scene).selectAll(".network-node")
    const move = drag()
      .clickDistance(4)
      .on("drag", function (event) {
        const i = Number(this.dataset.index)
        const edge = shown[i]
        const id = edge.node.id
        const box = scene.getBoundingClientRect()
        if (!box.width || !box.height) return
        const dx = (event.dx * 100) / box.width
        const dy = (event.dy * 100) / box.height
        const radius = dense ? layout.points[i].size / 2 + 3 : 0
        setDragging(edge)
        setMoved((prev) => {
          const point = prev[id] || layout.points[i]
          return {
            ...prev,
            [id]: {
              x: clamp(point.x + dx, dense ? (100 * radius) / size.width : 12),
              y: clamp(point.y + dy, dense ? (100 * radius) / size.height : 9),
            },
          }
        })
      })
      .on("end", () => setDragging(null))
    nodes.call(move)
    return () => {
      nodes.on(".drag", null)
    }
  }, [shown, layout, dense, size])

  function keys(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (dense && event.target.matches(".network-node")) {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
      if (step) {
        event.preventDefault()
        const index = (Number(event.target.dataset.index) + step + shown.length) % shown.length
        const next = layer.current.querySelector('[data-index="' + index + '"]')
        reveal(next)
        next.focus({ preventScroll: true })
        return
      }
    }
    const factor = { "+": 1.2, "=": 1.2, "-": 1 / 1.2, 0: 0 }[event.key]
    if (typeof factor !== "number") return
    event.preventDefault()
    controls.current(factor)
  }

  return (
    <div className="network-graph" data-nodes={shown.length} data-dense={dense} onKeyDown={keys}>
      <div
        className="graph-viewport"
        ref={frame}
        style={{ minHeight: layout.height }}
        role="group"
        aria-label={t("network")}
      >
        <div ref={layer} className="graph-scene" style={dense ? { "--zoom": scale } : undefined}>
          <svg
            className="graph-lines"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {dense ? (
              <>
                {layout.rings?.map(({ rx, ry }) => (
                  <ellipse key={rx} cx="50" cy="50" rx={rx} ry={ry} className="graph-ring" />
                ))}
                <path
                  d={spokes}
                  stroke="var(--traca-dimension)"
                  opacity={Math.min(0.46, 4 / Math.sqrt(shown.length)) * (active ? 0.42 : 1)}
                  strokeWidth={0.8}
                />
                {focus && (
                  <path
                    d={"M50 50L" + focus.x + " " + focus.y}
                    stroke="var(--action)"
                    strokeWidth={2}
                  />
                )}
              </>
            ) : (
              shown.map((edge, i) => (
                <path
                  key={edge.node.id}
                  d={branch(points[i])}
                  stroke={active === edge ? "var(--action)" : "var(--traca-dimension)"}
                  strokeWidth={active === edge ? 2 : 1.35}
                  opacity={active && active !== edge ? 0.42 : 1}
                />
              ))
            )}
            {from >= 0 &&
              shown.map(
                (edge, i) =>
                  shared.has(edge) && (
                    <path
                      key={"shared-" + edge.node.id}
                      className="shared-link"
                      d={
                        dense
                          ? "M" +
                            points[from].x +
                            " " +
                            points[from].y +
                            "L" +
                            points[i].x +
                            " " +
                            points[i].y
                          : crossLink(points[from], points[i])
                      }
                      stroke={dense ? "var(--action)" : "currentColor"}
                      strokeWidth={Math.min(2.3, 1 + 0.18 * shared.get(edge))}
                    />
                  ),
              )}
          </svg>
          <div
            className="network-center"
            title={center.display_name}
            data-short={center.display_name?.length <= 6}
          >
            <strong>{center.display_name}</strong>
            <span>
              {sampleSize} {t("papers")}
            </span>
          </div>
          {shown.map((edge, i) => {
            const { x, y } = points[i]
            const right = x > 50
            const tone = nodeTones[category(edge.node)]
            const label = titles[i]
            return (
              <button
                key={edge.node.id}
                type="button"
                className="network-node"
                data-index={i}
                tabIndex={dense && (selected ? edge !== selected : i !== 0) ? -1 : 0}
                data-tone={tone}
                data-light={!!layout.rings && edge.papers.length * 2 < shown[0].papers.length}
                style={
                  dense
                    ? {
                        top: y + "%",
                        left: x + "%",
                        "--diameter": points[i].size + "px",
                      }
                    : {
                        top: y + "%",
                        [right ? "right" : "left"]: 0,
                        width: (right ? 100 - x : x) + "%",
                        "--diameter": nodeDiameter(edge.papers.length, peak) + "px",
                      }
                }
                data-side={right ? "right" : "left"}
                data-active={active === edge}
                data-related={shared.has(edge)}
                data-dim={!!active && active !== edge && !shared.has(edge) && edge !== selected}
                aria-pressed={selected === edge}
                title={dense ? undefined : label}
                aria-label={label}
                onMouseEnter={() => preview(edge)}
                onMouseLeave={() => preview(null)}
                onFocus={(e) => {
                  if (e.currentTarget.matches(":focus-visible")) preview(edge)
                }}
                onBlur={() => preview(null)}
                onClick={() => choose(edge)}
              >
                {!dense && <span>{edge.node.display_name}</span>}
                <i>
                  {!dense || points[i].size * scale >= (edge.papers.length >= 10 ? 19 : 15)
                    ? edge.papers.length
                    : null}
                </i>
              </button>
            )
          })}
        </div>
        {labels.map(
          ({ i, dx, dy, width }) =>
            i !== from && (
              <span
                className="graph-name"
                key={shown[i].node.id}
                aria-hidden="true"
                style={{
                  left: screenX(i),
                  top: screenY(i),
                  width,
                  transform: `translate(${dx}px,${dy}px)`,
                }}
                data-dim={!!active && !shared.has(shown[i])}
              >
                {shown[i].node.display_name}
              </span>
            ),
        )}
        {focus && fx >= 0 && fx <= size.width && fy >= 0 && fy <= size.height && (
          <div
            className="graph-focus"
            aria-hidden="true"
            style={{
              "--fx": screenX(from),
              top: screenY(from),
              "--offset": offset + "px",
            }}
            data-below={below}
          >
            <strong>{active.node.display_name}</strong>
            <span>
              {active.papers.length} {t("papers")} · {yearRange(yearsOf(active.papers))}
            </span>
          </div>
        )}
      </div>
      <div className="graph-tools">
        {legend}
        <div className="graph-zoom">
          <button
            type="button"
            title={t("zoomOut")}
            aria-label={t("zoomOut")}
            disabled={scale <= 0.7}
            onClick={() => controls.current(1 / 1.2)}
          >
            <Minus />
          </button>
          <span>{Math.round(scale * 100)}%</span>
          <button
            type="button"
            title={t("zoomIn")}
            aria-label={t("zoomIn")}
            disabled={scale >= maxScale}
            onClick={() => controls.current(1.2)}
          >
            <Plus />
          </button>
          <button
            type="button"
            title={t("fit")}
            aria-label={t("fit")}
            onClick={() => controls.current(0)}
          >
            <Scan />
          </button>
        </div>
      </div>
    </div>
  )
}
