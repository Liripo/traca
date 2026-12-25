import { useEffect, useRef } from "react"
import { paintField } from "../src/paintField"
import config from "../nsh.json"

export function themeVars(dark) {
  const palette = config.theme.cssVars[dark ? "dark" : "light"]
  return Object.fromEntries(Object.entries(palette).map(([key, value]) => ["--traca-" + key, value]))
}

export function Field({ dark }) {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    const vars = themeVars(dark)
    function draw() {
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      const scale = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      const ctx = canvas.getContext("2d")
      ctx.scale(scale, scale)
      paintField(
        ctx,
        w,
        h,
        [1, 2, 3].map((i) => vars["--traca-chart-" + i]),
      )
    }
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [dark])
  return <canvas className="field" aria-hidden="true" ref={ref} />
}
