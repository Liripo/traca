import { useEffect, useRef, useState } from "react"
import { Check, Loader2, RotateCcw, X } from "lucide-react"
import { Button } from "./Controls"
import {
  classificationInput,
  classificationScopes,
  requestClassification,
  reviewChanges,
} from "./ai.mjs"

const messages = {
  language: "aiLanguage",
  invalid: "aiInvalid",
  busy: "aiBusy",
  changed: "aiChanged",
  unavailable: "aiUnavailable",
  forbidden: "aiUnavailable",
  timeout: "aiTimeout",
  offline: "aiOffline",
}

export function AiReview({ t, papers, base, rpc, active, onApply, close }) {
  const scopes = classificationScopes(papers, base)
  const [scope, setScope] = useState(scopes[0]?.[0])
  const [model, setModel] = useState(null)
  const [pending, setPending] = useState("")
  const [error, setError] = useState("")
  const [changes, setChanges] = useState(active)
  const [excluded, setExcluded] = useState(new Set())
  const current = useRef(null)

  async function run(method) {
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    const { signal } = controller
    setPending(method)
    setError("")
    try {
      const input =
        method === "model"
          ? {}
          : {
              ...model,
              ...classificationInput(papers, base, scope, t("languageCode")),
            }
      const result = await requestClassification(rpc, method, input, signal)
      if (signal.aborted) return
      if (method === "model") setModel(result)
      else {
        setChanges(reviewChanges(result, input, papers, base))
        setExcluded(new Set())
      }
    } catch (err) {
      if (signal.aborted) return
      if (err.message === "changed") setModel(null)
      setError(
        messages[err.message] ||
          (err.name === "TimeoutError"
            ? "aiTimeout"
            : method === "model"
              ? "aiUnavailable"
              : "aiFailed"),
      )
    } finally {
      if (!signal.aborted) setPending("")
    }
  }
  useEffect(() => {
    if (!active) run("model")
    const offline = () => {
      current.current?.abort()
      setPending("")
      setError("aiOffline")
    }
    window.addEventListener("offline", offline)
    return () => {
      current.current?.abort()
      window.removeEventListener("offline", offline)
    }
  }, [papers, active])
  const picked = changes?.filter((g) => !excluded.has(g)) || []
  const count = picked.reduce((sum, g) => sum + g.works.length, 0)
  return (
    <section
      className="ai-review"
      aria-label={t("aiClassify")}
      onKeyDown={(e) => {
        if (e.key === "Escape") close()
      }}
    >
      <div className="flex justify-between gap-2 items-center">
        <strong>{t(active ? "aiApplied" : changes ? "aiPreview" : "aiClassify")}</strong>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t(pending ? "cancel" : "close")}
          onClick={close}
        >
          <X />
        </Button>
      </div>
      {changes ? (
        <>
          {!changes.length && <p className="text-muted-foreground">{t("aiEmpty")}</p>}
          <div className="ai-proposals">
            {changes.map((g, i) => (
              <div className="flex items-start gap-2" key={i}>
                {!active && (
                  <input
                    type="checkbox"
                    className="mt-1 accent-primary"
                    aria-label={g.name}
                    checked={!excluded.has(g)}
                    onChange={(e) => {
                      const next = new Set(excluded)
                      if (e.target.checked) next.delete(g)
                      else next.add(g)
                      setExcluded(next)
                    }}
                  />
                )}
                <details className="min-w-0 flex-1">
                  <summary className="cursor-pointer font-medium text-primary">
                    <span lang="en">{g.name}</span> · {g.works.length}
                  </summary>
                  {g.works.map((w) => (
                    <p className="py-1 text-xs" key={w.id}>
                      <span className="text-muted-foreground">{base.byPaper.get(w).name} · </span>
                      {w.display_name}
                    </p>
                  ))}
                </details>
                <p className="flex-1 text-muted-foreground">{g.reason}</p>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            {active ? (
              <Button size="sm" variant="outline" onClick={() => onApply(null)}>
                <RotateCcw />
                {t("aiRestore")}
              </Button>
            ) : (
              <>
                <Button size="sm" variant="ghost" onClick={() => setChanges(null)}>
                  {t("aiScope")}
                </Button>
                <Button size="sm" disabled={!count} onClick={() => onApply(picked)}>
                  <Check />
                  {t("aiAccept")} · {count}
                </Button>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-muted-foreground">{t("aiNotice")}</p>
          {error && (
            <p role="alert" className="mt-2 text-destructive">
              {t(error)}
            </p>
          )}
          <div className="flex gap-2 items-center flex-wrap mt-3">
            {model && (
              <span className="text-xs text-muted-foreground mr-auto break-all">
                {model.provider} · {model.model}
              </span>
            )}
            <select
              aria-label={t("aiScope")}
              disabled={!!pending}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              {scopes.map(([key, n]) => (
                <option key={key} value={key}>
                  {t(key)} · {n}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={!!pending || !scope}
              onClick={() => run(model ? "classify" : "model")}
            >
              {pending && <Loader2 className="animate-spin" />}
              {t(
                pending
                  ? pending === "model"
                    ? "aiConnecting"
                    : "aiWorking"
                  : model
                    ? "aiStart"
                    : "retry",
              )}
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
