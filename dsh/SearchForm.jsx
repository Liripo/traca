import { useEffect, useId, useRef, useState } from "react"
import { ArrowUpRight, ChevronDown, History, Search, SlidersHorizontal, X } from "lucide-react"
import { Button, Input } from "./Controls"
import { initialSearch, searchKinds } from "./search.mjs"

const tipKey = "traca.openAlexTipSeen.v1"
let shown = false

function SetupTip({ t, open }) {
  const [visible, setVisible] = useState(() => {
    try {
      return !shown && !window.localStorage.getItem(tipKey)
    } catch {
      return !shown
    }
  })
  useEffect(() => {
    if (!visible) return
    shown = true
    try {
      window.localStorage.setItem(tipKey, "1")
    } catch {
      // Keep the in-memory flag when storage is unavailable.
    }
  }, [visible])
  if (!visible) return null
  return (
    <span className="setup-tip inline-flex flex-wrap items-center gap-1 text-sm">
      <button
        type="button"
        className="text-primary font-medium"
        aria-haspopup="dialog"
        onClick={open}
      >
        {t("openSetup")}
      </button>
      <button
        type="button"
        className="p-1"
        aria-label={t("skipTip")}
        onClick={() => setVisible(false)}
      >
        <X size={14} />
      </button>
    </span>
  )
}

function RecentQueries({ history, onSearch, viewAll, save, t }) {
  return (
    <section className="recent-queries" aria-label={t("recentQueries")}>
      <div>
        <h2>{t("recentQueries")}</h2>
        {history.length > 4 && (
          <button type="button" onClick={viewAll}>
            {t("viewAllQueries")} · {history.length}
          </button>
        )}
      </div>
      {history.slice(0, 4).map((item, i) => (
        <div key={i}>
          <button type="button" onClick={() => onSearch(item)}>
            <History size={16} />
            <span>{item.query}</span>
            <small>{item.affiliation || (item.kind !== "auto" && t(item.kind))}</small>
            <ArrowUpRight size={15} />
          </button>
          <button
            type="button"
            aria-label={t("remove") + " " + item.query}
            onClick={() => save(history.filter((_, n) => n !== i))}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </section>
  )
}

export function SearchForm({
  t,
  value,
  plan,
  onChange,
  onSearch,
  loading,
  showHint,
  history,
  save,
  showSetup,
}) {
  const [expanded, setExpanded] = useState(false)
  const [visible, setVisible] = useState(false)
  const [index, setIndex] = useState(-1)
  const draft = useRef()
  const firstArrow = useRef()
  const input = useRef(null)
  const current = useRef(null)
  const listId = useId()
  const showHistory = visible && !!history.length
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" })
  }, [index])
  function close(restore = false) {
    if (restore && index >= 0) onChange(draft.current)
    setVisible(false)
    setIndex(-1)
  }
  function navigate(e) {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || !history.length) return
    if (e.key === "Escape" && showHistory) {
      e.preventDefault()
      e.stopPropagation()
      close(true)
      return
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
    e.preventDefault()
    e.stopPropagation()
    if (index < 0) {
      draft.current = value
      firstArrow.current = e.key
    }
    const next = Math.min(history.length - 1, index + (e.key === firstArrow.current ? 1 : -1))
    if (next < 0) return close(true)
    setVisible(true)
    setIndex(next)
    onChange(history[next])
  }
  const controlsId = useId()
  const { query, kind, affiliation } = value
  const filtered = kind !== "auto" || !!affiliation.trim()
  const hint = plan.scope
    ? t("directoryHint")
    : !plan.identifier && plan.term !== plan.query
      ? t("term") + " · " + plan.term
      : null
  const hintKind = affiliation.trim() ? "author" : kind
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        if (!loading && plan.query) {
          close()
          onSearch(value)
        }
      }}
    >
      <div
        className="search-form"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) close()
        }}
      >
        <Search className="size-[21px] text-muted-foreground shrink-0" />
        <Input
          type="search"
          ref={input}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showHistory}
          aria-controls={showHistory ? listId : undefined}
          aria-activedescendant={index >= 0 ? listId + "-" + index : undefined}
          onKeyDown={navigate}
          onFocus={() => {
            if (!showHint && !query && history.length) setVisible(true)
          }}
          autoComplete="off"
          aria-label={t(hintKind + "Hint")}
          placeholder={t(hintKind + "Hint")}
          value={query}
          maxLength={500}
          onChange={(event) => {
            close()
            onChange({ ...value, query: event.target.value })
          }}
        />
        {history.length > 0 && (
          <button
            type="button"
            className="history-toggle"
            aria-label={t("history")}
            title={t("historyKeys")}
            aria-expanded={showHistory}
            onClick={() => {
              input.current.focus()
              if (showHistory) close(true)
              else setVisible(true)
            }}
          >
            <History size={18} />
          </button>
        )}
        <Button type="submit" disabled={!!loading}>
          {t("search")}
        </Button>
        {showHistory && (
          <div className="search-history" onMouseDown={(event) => event.preventDefault()}>
            <div className="flex gap-2 items-center px-2 pb-1 text-xs text-muted-foreground">
              <strong>{t("history")}</strong>
              <span className="wide">{t("historyKeys")}</span>
              <button
                type="button"
                className="ml-auto"
                onClick={() => {
                  close(true)
                  save([])
                }}
              >
                {t("clearHistory")}
              </button>
            </div>
            <div id={listId} role="listbox" aria-label={t("history")}>
              {history.map((item, i) => (
                <div key={i} className="history-row" ref={i === index ? current : null}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={i === index}
                    id={listId + "-" + i}
                    onClick={() => {
                      close()
                      onSearch(item)
                    }}
                  >
                    <History className="size-4 shrink-0 text-muted-foreground" />
                    <span className="break-words">{item.query}</span>
                    <span className="break-words ml-auto text-xs text-muted-foreground">
                      {[t(item.affiliation ? "author" : item.kind), item.affiliation]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={t("remove") + " " + item.query}
                    onClick={() => {
                      if (index >= 0) onChange(draft.current)
                      setIndex(-1)
                      save(history.filter((_, n) => n !== i))
                      if (history.length === 1) close()
                    }}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="search-options">
        {showHint && !query && !filtered && !expanded && showSetup && (
          <SetupTip t={t} open={showSetup} />
        )}
        {showHint && !expanded && !filtered && !query && (
          <span className="namesake-hint">{t("findNamesake")}</span>
        )}
        {hint && (showHint || (!loading && plan.scope)) && (
          <span className="break-words min-w-0">{hint}</span>
        )}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={controlsId}
          className="inline-flex items-center gap-1.5 py-2 text-primary font-medium"
          onClick={() => setExpanded(!expanded)}
        >
          <SlidersHorizontal className="size-4" />
          {t("advanced")}
          <ChevronDown className={"size-4" + (expanded ? " rotate-180" : "")} />
        </button>
        {filtered && !expanded && !plan.identifier && (
          <span className="max-w-full break-words text-primary">
            {[t(hintKind), affiliation.trim()].filter(Boolean).join(" · ")}
          </span>
        )}
        {filtered && (
          <button type="button" onClick={() => onChange({ ...initialSearch, query })}>
            {t("resetFilters")}
          </button>
        )}
      </div>
      <div id={controlsId} hidden={!expanded} className="advanced-search">
        <label>
          {t("searchKind")}
          <select
            value={kind}
            onChange={(event) => {
              const next = event.target.value
              onChange({ query, kind: next, affiliation: next === "author" ? affiliation : "" })
            }}
          >
            {searchKinds.map((k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </label>
        {(kind === "auto" || kind === "author") && (
          <label>
            {t("affiliation")}
            <Input
              autoComplete="off"
              value={affiliation}
              disabled={!!plan.identifier}
              maxLength={200}
              placeholder={t("affiliationHint")}
              onChange={(event) => onChange({ ...value, affiliation: event.target.value })}
            />
          </label>
        )}
      </div>
      {showHint && !expanded && !showHistory && !query && !filtered && history.length > 0 && (
        <RecentQueries
          history={history}
          save={save}
          onSearch={onSearch}
          t={t}
          viewAll={() => {
            input.current.focus()
            setVisible(true)
          }}
        />
      )}
    </form>
  )
}
