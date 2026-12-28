const leaderCount = (count) => (count >= 48 ? 6 : 0)

// On a medium-sized graph, put the strongest connections on the inner
// ellipse. Leave room between the ellipses for horizontal name labels.
function ringLayout(edges, width, height) {
  const n = edges.length
  const inner = n < 15 ? 4 : 6
  const middle = 2 * Math.round((n - inner) / 5)
  const counts = n <= 24 ? [inner, n - inner] : [inner, middle, n - inner - middle]
  const rx = width / 2 - Math.min(52, width * 0.09)
  const ry = height / 2 - Math.min(34, height * 0.09)
  const firstX = Math.min(0.62, Math.max(0.44, 104 / rx))
  const firstY = Math.min(0.62, Math.max(0.42, 72 / ry))
  const peak = Math.max(1, edges[0].papers.length)
  const diameter = Math.min(39, Math.sqrt((width * height) / n) * 0.48)
  const points = []
  const rings = counts.map((count, index) => {
    const fraction = index / (counts.length - 1)
    const x = (100 * rx * (firstX + fraction * (1 - firstX))) / width
    const y = (100 * ry * (firstY + fraction * (1 - firstY))) / height
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * (i + (index === counts.length - 1 ? 0 : 0.5))) / count
      const weight = edges[points.length].papers.length / peak
      points.push({
        x: 50 - x * Math.sin(angle),
        y: 50 - y * Math.cos(angle),
        size: diameter * (0.23 + 0.77 * Math.sqrt(weight)),
      })
    }
    return { rx: x, ry: y }
  })
  return { points, rings }
}

// Spend more space on frequent collaborators. A golden-angle spiral keeps
// consecutive items apart without a force simulation or random initial state.
function spiralLayout(edges, width, height) {
  const rx = Math.max(1, width / 2 - 20)
  const ry = Math.max(1, height / 2 - 18)
  // A central band leaves label space for the most frequent connections.
  const leaders = leaderCount(edges.length)
  const inner = Math.min(
    0.72,
    Math.max(leaders ? 0.59 : 0.36, 66 / ry, Math.min(width * 0.19, 105) / rx),
  )
  const weights = edges.map(({ papers }) => Math.max(1, papers.length))
  const total = weights.slice(leaders).reduce((sum, w) => sum + w, 0)
  const unit = Math.sqrt((Math.PI * rx * ry * (1 - inner ** 2)) / total)
  const turn = Math.PI * (3 - Math.sqrt(5))
  let used = 0
  const points = weights.map((weight, index) => {
    const size = Math.min(36, Math.max(2, unit * 0.47 * Math.sqrt(weight)))
    if (index < leaders) {
      return {
        x: index % 2 ? (index < 4 ? 68 : 75) : index < 4 ? 32 : 25,
        y: index < 2 ? 33 : index < 4 ? 67 : 50,
        size: Math.min(size, height * 0.1),
      }
    }
    const fraction = (used + weight / 2) / total
    used += weight
    const radius = Math.sqrt(inner ** 2 + (1 - inner ** 2) * fraction)
    const angle = index * turn - 2.4
    return {
      x: 50 + (100 * rx * radius * Math.cos(angle)) / width,
      y: 50 + (100 * ry * radius * Math.sin(angle)) / height,
      size,
    }
  })
  return { points }
}

export function denseLayout(edges, width, height) {
  const layout = edges.length > 8 && edges.length <= 64 ? ringLayout : spiralLayout
  const { points, rings } = layout(edges, width, height)
  // Check only adjacent bins. Even a very wide panel or a large jump in
  // paper counts must not make one circle cover a neighbor.
  const bins = new Map()
  const binSize = 40
  const stride = Math.ceil(width / binSize) + 2
  for (const p of points) {
    const cell =
      Math.floor(((p.x / 100) * width) / binSize) +
      stride * Math.floor(((p.y / 100) * height) / binSize)
    for (const row of [-stride, 0, stride]) {
      for (let col = -1; col <= 1; col++) {
        for (const other of bins.get(cell + row + col) || []) {
          const distance = Math.hypot(
            ((p.x - other.x) * width) / 100,
            ((p.y - other.y) * height) / 100,
          )
          const ratio = (0.93 * distance) / ((p.size + other.size) / 2)
          if (ratio < 1) {
            p.size *= ratio
            other.size *= ratio
          }
        }
      }
    }
    if (!bins.has(cell)) bins.set(cell, [])
    bins.get(cell).push(p)
  }
  return { points, rings, height: 316 }
}

// Labels stay at reading size during zoom. Reserve each visible dot before
// placing names so a label never masks a less frequent collaborator.
export function placeLabels(points, names, width, height, view) {
  const { x, y, k } = view
  const step = 2
  const cols = Math.ceil(width / step)
  const grid = new Uint8Array(cols * Math.ceil(height / step))
  function box(left, top, w, h, mark) {
    if (left + w <= 0 || top + h <= 0 || left >= width || top >= height) return false
    if (!mark && (left < 4 || top < 4 || left + w > width - 4 || top + h > height - 4)) return false
    const x1 = Math.max(0, Math.floor(left / step))
    const x2 = Math.min(cols, Math.ceil((left + w) / step))
    const y2 = Math.min(Math.ceil(height / step), Math.ceil((top + h) / step))
    for (let row = Math.max(0, Math.floor(top / step)); row < y2; row++) {
      const start = row * cols
      if (mark) grid.fill(1, start + x1, start + x2)
      else for (let j = x1; j < x2; j++) if (grid[start + j]) return false
    }
    return true
  }
  const candidates = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const cx = x + (width * k * p.x) / 100
    const cy = y + (height * k * p.y) / 100
    const r = (p.size * k) / 2
    if (cx + r < 0 || cy + r < 0 || cx - r > width || cy - r > height) continue
    box(cx - r - 1, cy - r - 1, 2 * r + 2, 2 * r + 2, true)
    candidates.push({ i, cx, cy, r })
  }
  const half = Math.min(90, width * 0.16) * Math.min(1, k)
  box(x + (k * width) / 2 - half, y + (k * height) / 2 - 44, 2 * half, 88, true)
  const labels = []
  for (const { i, cx, cy, r } of candidates) {
    const w = names[i].width
    const h = 17
    const right = cx + r + 5,
      left = cx - r - 5 - w
    const sides = cx < width / 2 ? [left, right] : [right, left]
    if (i < leaderCount(points.length)) sides.reverse()
    const slots = [
      [sides[0], cy - h / 2],
      [sides[1], cy - h / 2],
      [cx - w / 2, cy + r + 5],
      [cx - w / 2, cy - r - h - 5],
    ]
    for (const [a, b] of slots) {
      if (!box(a, b, w, h, false)) continue
      box(a - 3, b - 2, w + 6, h + 4, true)
      labels.push({ i, dx: a - cx, dy: b - cy, width: w })
      break
    }
  }
  return labels
}
