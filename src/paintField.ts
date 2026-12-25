// The illustration is independent of the data returned by OpenAlex.
type Drawing = {
  fillStyle: unknown
  strokeStyle: unknown
  globalAlpha: unknown
  lineWidth: unknown
  beginPath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  stroke(): void
  arc(x: number, y: number, r: number, start: number, end: number): void
  fill(): void
}
function dot(cx: Drawing, x: number, y: number, radius: number) {
  cx.beginPath()
  cx.arc(x, y, radius, 0, Math.PI * 2)
  cx.fill()
}

export function paintField(cx: Drawing, w: number, h: number, colors: unknown[]) {
  let seed = 392
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let n = 0; n < 3; n++) {
    const color = colors[n]
    const nodes: { x: number; y: number; r: number }[] = []
    for (let i = 0; i < Math.min(w * 0.18, 240); i++) {
      const t = random()
      const wave = Math.cos(t * 5.6 + n * 1.1 - 0.8)
      nodes.push({
        x: w * t,
        y: h * (0.88 - wave * 0.15 + (random() - 0.5) * 0.32),
        r: 1 + random() ** 5 * 5,
      })
    }
    cx.strokeStyle = color
    cx.lineWidth = 0.75
    for (const node of nodes) {
      let count = 0
      for (const other of nodes) {
        const length = Math.hypot(node.x - other.x, node.y - other.y)
        if (other.x <= node.x || length > 135 || ++count > 4) continue
        cx.globalAlpha = 0.3 * (1 - length / 160)
        cx.beginPath()
        cx.moveTo(node.x, node.y)
        cx.lineTo(other.x, other.y)
        cx.stroke()
      }
      cx.fillStyle = color
      cx.globalAlpha = 0.35 + node.r * 0.09
      dot(cx, node.x, node.y, node.r)
      if (node.r > 4.8) {
        cx.globalAlpha = 0.1
        dot(cx, node.x, node.y, node.r * 2.6)
      }
    }
  }
}
