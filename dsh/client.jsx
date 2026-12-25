import { Panel } from "./Panel.jsx"
import { zh, en } from "./strings.mjs"
import logo from "../assets/yanji.svg"

const id = "traca"
export const inject = ["locale", "slots"]

function TracaIcon() {
  return <img width="17" height="17" alt="" src={logo} style={{ display: "block" }} />
}

export function apply(ctx) {
  const t = ctx.locale.bind(id)
  ctx.effect(() => ctx.locale.register(id, { zh, en }), "traca: dictionaries")
  function seat(name, options, Component) {
    ctx.effect(
      () => ctx.slots.inject(name, () => ctx.slots.register({ name, locale: id, ...options }, Component)),
      "traca: " + name,
    )
  }
  seat("main", { key: id }, Panel)
  seat("sidebar.panellist", { id, order: 15, label: () => t("title") }, TracaIcon)
}
