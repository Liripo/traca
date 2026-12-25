import { paintField } from "../paintField"
import { Canvas, token, type CanvasRenderingContext2D } from "nsh"

function dot(cx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  cx.beginPath()
  cx.arc(x, y, radius, 0, Math.PI * 2)
  cx.fill()
}

export function Mark() {
  return (
    <Canvas
      class="w-9 h-9"
      draw={(cx) => {
        cx.fillStyle = token("primary")
        cx.strokeStyle = token("primary")
        cx.lineWidth = 3
        cx.beginPath()
        cx.moveTo(5, 11)
        cx.lineTo(29, 6)
        cx.lineTo(14, 30)
        cx.lineTo(17, 13)
        cx.stroke()
        dot(cx, 5, 11, 4)
        dot(cx, 29, 6, 5)
        dot(cx, 14, 30, 4)
        dot(cx, 17, 13, 2.8)
      }}
    />
  )
}

export function Field() {
  return (
    <Canvas
      class="absolute inset-0"
      draw={(cx, { width, height }) =>
        paintField(cx, width, height, [token("chart-1"), token("chart-2"), token("chart-3")])
      }
    />
  )
}
