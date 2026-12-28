import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react"
import {
  ArrowLeft,
  ArrowRight,
  House,
  ArrowUpRight,
  ChevronRight,
  RefreshCw,
  Settings2,
  Building2,
  FileText,
  UserRound,
  Tags,
} from "lucide-react"
import { asHit, shortId } from "../skills/traca/scripts/alex.ts"
import {
  Button,
  Card,
  CardContent,
  Input,
  Readout,
  Skeleton,
  SourceLabel,
  Message,
} from "./Controls"
import { initialNavigation, navigate } from "./navigation.mjs"
import { SearchForm } from "./SearchForm"
import {
  initialSearch,
  planSearch,
  resultKind,
  filterCandidates,
  loadMoreAuthors,
  namesakes,
  openReviewLink,
  requestPage,
  searchKey,
  searchLookup,
  loadHistory,
  recentSearches,
  saveHistory,
} from "./search.mjs"
import { createQueryCache } from "./query-cache.mjs"
import { SearchSettings, loadFallback } from "./SearchSettings"
import { PaperResults } from "./PaperTable"
import { Profile, CopyButton } from "./Profile"
import { AuthorPicker } from "./AuthorPicker"
import { orcidId, sourceLink } from "./analysis.mjs"
import { canSwitchSource, createOpenAlexReader, createReader, RateLimit } from "./openalex.mjs"
import { atInstitution } from "./institutions.mjs"
import { alternateHit, refineAuthor, selectedProfile, supplementAuthors } from "./crossref.mjs"
import { Field } from "./Field"
import logo from "../assets/yanji.svg"

const resultIcons = { author: UserRound, institution: Building2, paper: FileText, topic: Tags }

function Entry({ hit, open, label, evidence }) {
  const Icon = resultIcons[resultKind(hit)] || Building2
  return (
    <Button
      variant="ghost"
      className="result-entry flex w-full gap-3 items-center py-3 px-3 text-left h-auto whitespace-normal"
      onClick={() => open(hit)}
    >
      <span className="result-icon">
        <Icon size={18} />
      </span>
      <span className="flex-1 min-w-0 break-words">
        {label && <span className="result-kind">{label}</span>}
        <strong className="text-[15px] font-semibold">
          {hit.entity.display_name || shortId(hit.entity)}
        </strong>
        <span className="block text-muted-foreground text-sm mt-1 font-normal">{hit.detail}</span>
        {evidence && (
          <span className="block text-primary text-xs mt-1 font-normal">{evidence}</span>
        )}
      </span>
      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Button>
  )
}

function Candidates({ page, t, open, edit, search, loadMore, loadingMore }) {
  if (page.hits.length && page.hits.every((hit) => hit.paper)) {
    return <PaperResults page={page} t={t} open={open} edit={edit} />
  }
  const query = page.narrow || ""
  const exact = namesakes(page)
  const candidates = page.onlyNamesakes ? exact : page.hits
  const matches = filterCandidates(candidates, query)
  const name = page.scope?.input || page.query
  const canRefine = page.form && !planSearch(page.form).identifier
  const orcid = orcidId(query)
  const reviewLink = openReviewLink(page)
  const more = page.moreAuthors && (
    <Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>
      {loadingMore ? t("loading") : t("moreAuthors")}
      <span className="text-muted-foreground">
        {page.hits.filter((hit) => resultKind(hit) === "author").length} / {page.moreAuthors.total}
      </span>
    </Button>
  )
  return (
    <>
      {reviewLink && (
        <Button asChild variant="outline" size="sm">
          <a href={reviewLink} target="_blank" rel="noopener noreferrer">
            {t("searchOpenReview")} <ArrowUpRight />
          </a>
        </Button>
      )}
      {page.hits.length > 1 && page.hits.some((hit) => resultKind(hit) === "author") && (
        <form
          className="flex flex-wrap items-center gap-3 mb-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!query.trim() || !canRefine) return
            search({ kind: "author", query: orcid || name, affiliation: orcid ? "" : query.trim() })
          }}
        >
          <Input
            className="max-w-md flex-1 min-w-[180px] shadow-none"
            value={query}
            type="search"
            aria-label={t("narrowMatches")}
            placeholder={t("narrowMatches")}
            onChange={(e) => edit({ narrow: e.target.value })}
          />
          {exact.length > 1 && exact.length < page.hits.length && (
            <Button
              type="button"
              variant={page.onlyNamesakes ? "default" : "outline"}
              aria-pressed={!!page.onlyNamesakes}
              onClick={() => edit({ onlyNamesakes: !page.onlyNamesakes })}
            >
              {t("onlyNamesakes")} · {exact.length}
            </Button>
          )}
          {query.trim() && (
            <span className="text-muted-foreground text-sm shrink-0" aria-live="polite">
              {matches.length} / {candidates.length}
            </span>
          )}
          {canRefine && (
            <Button type="submit" variant="outline" disabled={!query.trim()}>
              {t(orcid ? "onlineOrcid" : "onlineAffiliation")}
            </Button>
          )}
          {more}
        </form>
      )}
      {query.trim() && !matches.length && <Message>{t("noMatch")}</Message>}
      {matches.map(({ hit, evidence }) => (
        <Entry
          key={hit.entity.id}
          hit={hit}
          open={open}
          label={t(resultKind(hit))}
          evidence={evidence}
        />
      ))}
      {more && matches.length > 10 && <div className="flex justify-center mt-3">{more}</div>}
    </>
  )
}

function Paper({ work, t, open }) {
  const authors = work.authorships.filter((a) => a.author.id)
  const withAffiliations = authors.some((a) => a.institutions?.some((n) => n.display_name))
  const link = sourceLink(work)
  const venue = work.venue || work.primary_location?.source?.display_name
  return (
    <article className="publication">
      <div className="record-heading">
        <div>
          <div className="publication-info">
            <SourceLabel t={t} source={work.source} />
            {work.publication_year && <span>{work.publication_year}</span>}
            {venue && <span>{venue}</span>}
          </div>
          <h2>{work.display_name}</h2>
        </div>
        <Readout count={work.cited_by_count ?? "—"} label={t("by")} />
      </div>
      <div className="publication-tools">
        <Button asChild size="sm">
          <a href={link} rel="noopener noreferrer" target="_blank">
            {t("source")}
            <ArrowUpRight />
          </a>
        </Button>
        <CopyButton work={work} t={t} />
        {work.doi && <span>DOI {work.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")}</span>}
      </div>
      <div className="authors-heading">
        <h3>
          {t("authorList")} <span>{authors.length}</span>
        </h3>
        {authors.length > 0 && !withAffiliations && <span>{t("noAffiliation")}</span>}
      </div>
      {work.is_authors_truncated && <Message>{t("truncated")}</Message>}
      {authors.length === 0 ? (
        <Message>{t("noAuthors")}</Message>
      ) : (
        <div className="publication-authors" data-affiliations={withAffiliations}>
          {authors.map(({ author, institutions }, i) => {
            const affiliation = institutions
              ?.map((n) => n.display_name)
              .filter(Boolean)
              .join(" / ")
            const detail =
              [affiliation, author.orcid && "ORCID " + author.orcid].filter(Boolean).join(" · ") ||
              (author.source === "crossref" ? "Crossref" : shortId(author))
            return (
              <button type="button" key={author.id + i} onClick={() => open(asHit(author, detail))}>
                <span className="entry-number">{String(i + 1).padStart(2, "0")}</span>
                <span className="publication-author">
                  <strong>{author.display_name}</strong>
                  {author.orcid && <small>ORCID {author.orcid.split("/").pop()}</small>}
                </span>
                {withAffiliations && (
                  <span className="publication-affiliation">
                    {affiliation || t("noAffiliation")}
                  </span>
                )}
                <ChevronRight size={16} />
              </button>
            )
          })}
        </div>
      )}
    </article>
  )
}

function Failure({ t, error, retry, alternate }) {
  const limited = error instanceof RateLimit
  const until = limited ? error.until : 0
  const waitLabel =
    limited && error.service === "Crossref" ? "crossrefLimited" : error.daily ? "budget" : "limited"
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!until) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now() + 100))
    return () => clearTimeout(timer)
  }, [until])
  const blocked = now < until
  const time = blocked
    ? new Date(until).toLocaleString(t("title") === "研迹" ? "zh-CN" : "en", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      })
    : ""
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 px-3 mt-3 bg-card rounded-xl border">
      <Message alert>
        {limited ? (blocked ? t(waitLabel) + " " + time : t("ready")) : error}
      </Message>
      {alternate && (
        <Button size="sm" onClick={alternate} title={t("crossrefHint")}>
          {t("crossref")}
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={blocked} onClick={retry}>
        {t("retry")}
      </Button>
    </div>
  )
}

function CacheStatus({ t, savedAt, refresh }) {
  const date = new Date(savedAt)
  const time = date.toLocaleString(t("languageCode"), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
  return (
    <div className="cache-status flex items-center gap-1">
      <span className="text-xs text-muted-foreground" role="status" title={time}>
        {t("cached")}
        <time className="wide" dateTime={date.toISOString()}>
          {" "}
          · {time}
        </time>
      </span>
      <Button size="sm" variant="ghost" onClick={refresh}>
        <RefreshCw />
        {t("searchAgain")}
      </Button>
    </div>
  )
}

export function Panel({ t, useTheme, rpc, connectionState }) {
  const [form, setForm] = useState(initialSearch)
  const [history, setHistory] = useState(loadHistory)
  const [settings, setSettings] = useState(false)
  const [keyStatus, setKeyStatus] = useState("loading")
  const [automatic, setAutomatic] = useState(loadFallback)
  const plan = planSearch(form)
  const [{ pages, index }, dispatch] = useReducer(navigate, initialNavigation)
  const stack = pages.slice(0, index)
  const canForward = index < pages.length
  const [pending, setPending] = useState(false)
  const loadingMore = pending === "moreAuthors"
  const loading = !loadingMore && pending
  const [error, setError] = useState("")
  const dark = useTheme((s) => s.active.colorScheme === "dark")
  const [reader] = useState(() => createOpenAlexReader(rpc))
  const [backup] = useState(() => createReader({ service: "Crossref" }))
  const [directory] = useState(() => createReader({ service: "ROR" }))
  const [cache] = useState(() => createQueryCache())
  const historyKeys = useRef(new Set())
  const request = useRef(null)
  const retry = useRef(null)
  const viewport = useRef(null)
  const offsets = useRef(new WeakMap())
  const page = stack.at(-1)
  const position = page?.papers || page?.hits || page?.review?.spec || page?.choices || page?.paper
  const supplement = !loading && !error && page?.supplement
  const home = !page
  const detail = !!(page?.hit || page?.paper || page?.review || page?.choices)
  useEffect(() => cache.start(), [cache])
  useEffect(() => {
    let live = true
    function sync(pending) {
      pending.then((state) => {
        if (live && pending === reader.keyStatus()) setKeyStatus(state)
      })
    }
    sync(reader.keyStatus())
    const unsubscribe = connectionState?.subscribe(() => {
      if (connectionState.getSnapshot() === "connected") sync(reader.reloadKey())
    })
    return () => {
      live = false
      unsubscribe?.()
    }
  }, [reader, connectionState])
  useEffect(() => {
    const offline = () => {
      reader.clear()
      backup.clear()
      directory.clear()
    }
    window.addEventListener("offline", offline)
    return () => {
      window.removeEventListener("offline", offline)
      request.current?.abort()
      offline()
    }
  }, [reader, backup, directory])
  useEffect(() => {
    if (!supplement) return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45000)])
    function finish(changes) {
      if (controller.signal.aborted) return
      dispatch({ type: "edit", supplement, changes: { ...changes, supplement: null } })
    }
    supplementAuthors(supplement, backup.forSignal(signal)).then(
      (result) => {
        if (controller.signal.aborted) return
        remember(page.lookup, result, page.retryOpenAlex)
        finish({ review: result.review })
      },
      () => finish({ partialAuthors: true }),
    )
    return () => controller.abort()
  }, [supplement, backup, cache, page?.lookup, page?.retryOpenAlex])
  useLayoutEffect(() => {
    viewport.current.scrollTop = loading ? 0 : offsets.current.get(position) || 0
  }, [position, loading])

  function save(items) {
    historyKeys.current = new Set(items.map(searchKey))
    setHistory(items)
    saveHistory(items)
  }

  // A result or a Crossref supplement may arrive after history was deleted.
  function remember(lookup, result, retryOpenAlex) {
    if (lookup && historyKeys.current.has(lookup.key)) cache.write(lookup, result, !!retryOpenAlex)
  }

  function clearCache() {
    historyKeys.current.clear()
    cache.clear()
  }

  function cancel() {
    // A new page can mount before the browser dispatches the last scroll event.
    if (position && !loading) offsets.current.set(position, viewport.current.scrollTop)
    request.current?.abort()
    request.current = null
    retry.current = null
    setPending(false)
    setError("")
  }
  async function run(task) {
    cancel()
    const { lookup, submitted, crossrefSpec, replace, fresh } = task
    const source = crossrefSpec || task.selection ? backup : reader
    const alternate = task.plan?.alternate || (task.hit && alternateHit(task.hit))
    const controller = new AbortController()
    request.current = controller
    try {
      if (!navigator.onLine) throw Error("Offline")
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(source === backup ? 45000 : 25000),
      ])
      if (task.moreAuthors) {
        setPending("moreAuthors")
        const changes = await loadMoreAuthors(task.moreAuthors, reader.forSignal(signal))
        signal.throwIfAborted()
        offsets.current.set(changes.hits, viewport.current.scrollTop)
        editPage(changes)
        return
      }
      const saved = lookup && !fresh ? await cache.read(lookup, signal) : null
      const cached = saved?.fallback && !automatic ? null : saved
      let result = cached?.result
      if (task.selection) {
        result = selectedProfile(task.selection.page, task.selection.selected)
      } else if (!cached) {
        setPending(source === backup ? "crossrefLoading" : "loading")
        result = await requestPage(task, source.forSignal(signal), directory.forSignal(signal))
      }
      signal.throwIfAborted()
      if (!navigator.onLine) throw Error("Offline")
      const retryOpenAlex = cached?.fallback ? task : task.retryOpenAlex
      if (!cached) remember(lookup, result, retryOpenAlex)
      dispatch({
        type: "open",
        replace,
        page: {
          ...result,
          form: submitted,
          lookup,
          retryOpenAlex,
          cachedAt: cached?.savedAt,
          refresh: cached ? task : undefined,
        },
      })
    } catch (err) {
      if (!controller.signal.aborted) {
        const switchable =
          navigator.onLine &&
          source === reader &&
          !task.onlyOpenAlex &&
          alternate &&
          canSwitchSource(err)
        const denied =
          source === reader && keyStatus === "saved" && (err.status === 401 || err.status === 403)
        if (switchable && automatic)
          return run({ ...task, crossrefSpec: alternate, retryOpenAlex: task, fresh: true })
        retry.current = { task, alternate: switchable ? alternate : null }
        if (denied) setError(t("keyRejected"))
        else if (err instanceof RateLimit) setError(err)
        else if (err?.message?.includes("未找到"))
          setError(t(source === backup ? "crossrefEmpty" : "noResults"))
        else setError(t(source === backup ? "crossrefOffline" : "offline"))
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
    }
  }
  function childLookup(slot, ...parts) {
    if (page?.lookup) return { key: page.lookup.key, slot, variant: JSON.stringify(parts) }
  }
  function searchAtInstitution(spec) {
    const submitted = page.form || form
    return run({
      plan: { query: submitted.query.trim(), scope: spec, alternate: spec },
      crossrefSpec: page.viaCrossref ? spec : null,
      submitted,
      lookup: childLookup("scope", page.viaCrossref || "paged", spec.organization?.id || "raw"),
    })
  }
  function searchAlternate(spec, replace = false) {
    if (!spec) return
    const slot = spec.affiliation ? "scope" : "profile"
    return run({ crossrefSpec: spec, replace, lookup: childLookup(slot, "crossref", spec) })
  }
  function manualCrossref() {
    const { task, alternate } = retry.current
    run({
      crossrefSpec: alternate,
      replace: task.replace,
      submitted: task.submitted,
      fresh: task.fresh,
      lookup: task.lookup && {
        ...task.lookup,
        variant: "crossref:" + (task.lookup.variant || ""),
      },
    })
  }
  function chooseAuthor(author, draft) {
    editPage({ draft })
    if (author) {
      const spec = alternateHit({
        entity: author,
        localName: page.query !== page.term ? page.query : undefined,
      })
      return searchAlternate({ ...spec, preferred: page.affiliation })
    }
    run({ selection: { page, selected: draft.selected } })
  }
  function refine(draft) {
    const spec = refineAuthor(page, draft.filter)
    if (!spec) return
    editPage({ draft })
    searchAlternate(spec)
  }
  function search(submitted) {
    const next = planSearch(submitted)
    if (!next.query) return
    save(recentSearches(history, submitted))
    setForm(submitted)
    run({ plan: next, submitted, lookup: searchLookup(submitted, next) })
  }
  function refresh(task, onlyOpenAlex = false) {
    if (task.submitted) {
      setForm(task.submitted)
      save(recentSearches(history, task.submitted))
    }
    run({ ...task, fresh: true, replace: true, onlyOpenAlex })
  }
  function show(hit, recent = false, replace = false) {
    cancel()
    if (hit.paper) {
      dispatch({ type: "open", page: { paper: hit.paper, lookup: page.lookup } })
      return
    }
    const spec = alternateHit(hit)
    if (hit.entity.source === "crossref") return searchAlternate(spec, replace)
    run({
      hit,
      recent,
      replace,
      lookup: childLookup("profile", hit.entity.id, recent, hit.affiliation, hit.localName),
    })
  }
  function moveTo(target) {
    cancel()
    setSettings(false)
    dispatch({ type: "move", index: target })
    const previousForm = pages[target - 1]?.form
    if (previousForm) setForm(previousForm)
  }
  function reset() {
    moveTo(0)
    setForm(initialSearch)
    viewport.current.scrollTop = 0
  }
  function reloadKey() {
    setKeyStatus("loading")
    const pending = reader.reloadKey()
    pending.then((state) => {
      if (pending === reader.keyStatus()) setKeyStatus(state)
    })
  }
  function openSettings(event) {
    // Give the native dialog a return target even on platforms where
    // clicking a button does not focus it.
    event.currentTarget.focus({ preventScroll: true })
    if (keyStatus === "unavailable" || keyStatus === "restart") reloadKey()
    setSettings(true)
  }
  function editPage(changes) {
    dispatch({ type: "edit", changes })
  }
  function navigationKeys(event) {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.shiftKey ||
      event.ctrlKey ||
      event.target.closest("input, textarea, select, [contenteditable=true]")
    )
      return
    const direction =
      event.metaKey && !event.altKey
        ? { "[": -1, "]": 1 }[event.key]
        : event.altKey && !event.metaKey
          ? { ArrowLeft: -1, ArrowRight: 1 }[event.key]
          : undefined
    if (direction !== -1 && direction !== 1) return
    if (direction === -1 ? home : !canForward) return
    event.preventDefault()
    event.stopPropagation()
    moveTo(index + direction)
  }
  const path = stack.flatMap((item, index) => (item.hit ? [{ item, index }] : []))
  const open = (hit) => show(hit)
  return (
    <div
      className="traca-root"
      lang={t("languageCode")}
      style={{ height: "100%", width: "100%", minWidth: 0, minHeight: 0 }}
    >
      <section
        className={
          "traca bg-background text-foreground" +
          (dark ? " traca-night" : "") +
          (page?.hit ? " research-mode" : "")
        }
        ref={viewport}
        onKeyDown={navigationKeys}
        aria-label={t("title")}
      >
        <style>{TRACA_STYLES}</style>
        <div className="stage" data-navigation={!home && !page.expanded}>
          <header className="bar">
            <nav className="page-navigation" aria-label={t("pageNavigation")}>
              {home && (
                <button
                  className="flex gap-2 items-center shrink-0"
                  aria-label={t("home")}
                  onClick={reset}
                >
                  <span
                    className="brand-mark"
                    aria-hidden="true"
                    style={{ maskImage: "url(" + JSON.stringify(logo) + ")" }}
                  />
                  <strong className="text-2xl font-semibold tracking-tight">Traca</strong>
                  {t("title") === "研迹" && (
                    <span className="wide text-lg font-medium text-muted-foreground">研迹</span>
                  )}
                </button>
              )}
              {(!home || canForward) && (
                <>
                  <Button
                    className="go-back"
                    size="icon"
                    variant="ghost"
                    disabled={home}
                    title={t("back")}
                    aria-label={t("back")}
                    aria-keyshortcuts="Alt+ArrowLeft Meta+["
                    onClick={() => moveTo(index - 1)}
                  >
                    <ArrowLeft />
                  </Button>
                  <Button
                    className="go-forward"
                    size="icon"
                    variant="ghost"
                    disabled={!canForward}
                    title={t("forward")}
                    aria-label={t("forward")}
                    aria-keyshortcuts="Alt+ArrowRight Meta+]"
                    onClick={() => moveTo(index + 1)}
                  >
                    <ArrowRight />
                  </Button>
                </>
              )}
              {!home && (
                <Button className="go-home" variant="ghost" onClick={reset}>
                  <House />
                  {t("goHome")}
                </Button>
              )}
            </nav>
            <div className="flex items-center gap-1">
              {page?.refresh && !loading && (
                <CacheStatus t={t} savedAt={page.cachedAt} refresh={() => refresh(page.refresh)} />
              )}
              <Button
                variant="ghost"
                aria-label={t("settings")}
                title={t("settings")}
                aria-haspopup="dialog"
                aria-expanded={settings}
                onClick={openSettings}
              >
                <Settings2 />
                <span className="wide">{t("settings")}</span>
              </Button>
            </div>
          </header>
          {settings && (
            <SearchSettings
              t={t}
              keyStatus={keyStatus}
              reloadKey={reloadKey}
              automatic={automatic}
              setAutomatic={(enabled) => {
                cancel()
                clearCache()
                setAutomatic(enabled)
              }}
              apply={async (key) => {
                cancel()
                setKeyStatus(await reader.setApiKey(key))
                clearCache()
              }}
              close={() => setSettings(false)}
              retryOpenAlex={
                page?.retryOpenAlex && !loading && !error
                  ? () => {
                      setSettings(false)
                      refresh(page.retryOpenAlex, true)
                    }
                  : null
              }
            />
          )}
          <main className={home ? "intro" : page?.hit ? "page research" : "page"}>
            {page?.hit && path.length > 1 && (
              <nav className="explore-path" aria-label={t("path")}>
                {path.map(({ item, index }) => (
                  <button
                    key={index}
                    type="button"
                    disabled={item === page}
                    onClick={() => moveTo(index + 1)}
                  >
                    {item.hit.localName || item.hit.entity.display_name}
                    {item !== page && <ChevronRight size={14} />}
                  </button>
                ))}
              </nav>
            )}
            {home && (
              <div className="welcome">
                <div>
                  <h1>
                    {t("lead")}
                    {t("focus")}
                  </h1>
                  <p>{t("subtitle")}</p>
                </div>
                <Field />
              </div>
            )}
            {!detail && (
              <SearchForm
                t={t}
                value={form}
                plan={plan}
                loading={loading}
                showHint={home && !loading && !error}
                onSearch={search}
                history={history}
                save={(items) => {
                  save(items)
                  cache.retain(historyKeys.current)
                }}
                showSetup={keyStatus === "empty" ? openSettings : null}
                onChange={(next) => {
                  cancel()
                  setForm(next)
                }}
              />
            )}
            {error && (
              <Failure
                t={t}
                error={error}
                alternate={retry.current?.alternate ? manualCrossref : null}
                retry={() => retry.current && run(retry.current.task)}
              />
            )}
            {loading ? (
              <div className="space-y-3 mt-3 bg-card rounded-xl border px-5 pb-5">
                <div className="flex justify-between items-center">
                  <Message>{t(loading)}</Message>
                  <Button size="sm" variant="ghost" onClick={cancel}>
                    {t("cancel")}
                  </Button>
                </div>
                <Skeleton className="w-3/4 h-5" />
                <Skeleton className="w-1/2 h-4" />
              </div>
            ) : page?.choices ? (
              <Card className="results-card">
                <CardContent>
                  <h2 className="flex flex-wrap items-center gap-3 text-xl font-semibold break-words">
                    {page.spec.input} · {t("selectOrg")}
                    <SourceLabel t={t} source="ror" />
                  </h2>
                  <Message>
                    {page.spec.affiliation} · {t("orgHelp")}
                  </Message>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => searchAtInstitution({ ...page.spec, raw: true })}
                  >
                    {t("rawOrg")}
                  </Button>
                  {page.choices.map((org) => (
                    <Entry
                      key={org.id}
                      hit={{ entity: org, detail: org.detail }}
                      open={() => searchAtInstitution(atInstitution(page.spec, org))}
                    />
                  ))}
                </CardContent>
              </Card>
            ) : page?.review ? (
              <AuthorPicker
                key={page.term + (page.affiliation || "")}
                page={page}
                t={t}
                choose={chooseAuthor}
                refine={refine}
              />
            ) : page?.hits ? (
              <Card className="results-card mt-3">
                <CardContent>
                  <h2 className="record-heading text-lg font-semibold mb-2">
                    <span className="min-w-0 break-words">
                      {page.query} {page.affiliation && "· " + page.affiliation}
                    </span>
                    <SourceLabel t={t} source={page.source} />
                    <Readout count={page.hits.length} label={t("results")} />
                  </h2>
                  {page.query !== page.term && (
                    <p className="text-sm text-muted-foreground mb-3 break-words">
                      {t("term")} · {page.term}
                    </p>
                  )}
                  {page.hits[0]?.partial && <Message>{t("partial")}</Message>}
                  {!page.hits.length && (
                    <Message>
                      {t(page.source === "crossref" ? "crossrefEmpty" : "noResults")}
                    </Message>
                  )}
                  {page.scope && !page.hits.length && (
                    <Button
                      size="sm"
                      variant="outline"
                      title={t("crossrefHint")}
                      onClick={() => searchAlternate(page.scope)}
                    >
                      {t("crossref")}
                    </Button>
                  )}
                  <Candidates
                    page={page}
                    t={t}
                    open={open}
                    edit={editPage}
                    search={search}
                    loadingMore={loadingMore}
                    loadMore={() => run({ moreAuthors: page })}
                  />
                </CardContent>
              </Card>
            ) : page?.paper ? (
              <Paper work={page.paper} open={open} t={t} />
            ) : page?.hit ? (
              <Profile
                key={page.hit.entity.id + page.recent}
                rpc={rpc}
                page={page}
                open={open}
                t={t}
                update={(h, r) => show(h, r, true)}
                edit={editPage}
              />
            ) : null}
          </main>
        </div>
      </section>
    </div>
  )
}
