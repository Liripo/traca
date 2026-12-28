import { Panel } from "./Panel.jsx"
import { zh, en } from "./strings.mjs"
import logo from "../assets/yanji.svg"

const id = "traca"
export const inject = ["locale", "slots", "theme", "connection"]

function TracaIcon() {
  const mask = "url(" + JSON.stringify(logo) + ") center / contain no-repeat"
  return (
    <span
      aria-hidden="true"
      style={{
        display: "block",
        width: 17,
        height: 17,
        background: "currentColor",
        mask,
        WebkitMask: mask,
      }}
    />
  )
}

export function apply(ctx) {
  const t = ctx.locale.bind(id)
  ctx.effect(() => ctx.locale.register(id, { zh, en }), "traca: dictionaries")
  function seat(name, options, Component) {
    ctx.effect(
      () =>
        ctx.slots.inject(name, () => ctx.slots.register({ name, locale: id, ...options }, Component)),
      "traca: " + name,
    )
  }
  function TracaPanel(props) {
    const connection = ctx.get("connection")
    return <Panel {...props} rpc={connection.rpc} connectionState={connection.state} />
  }
  seat("main", { key: id }, TracaPanel)
  seat("sidebar.panellist", { id, order: 15, label: () => t("title") }, TracaIcon)
}
