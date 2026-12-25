import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowUpRight, ChevronRight, Moon, Search, Sun } from "lucide-react"
import {
  lookup,
  publications,
  queryTerm,
  asHit,
  shortId,
  forRequest,
} from "../skills/traca/scripts/alex.ts"
import { Button, Card, CardContent, Input, Separator, Skeleton, Switch, Message } from "./Controls"
import { Profile, CopyButton } from "./Profile"
import { authorTerm, sourceLink } from "./analysis.mjs"
import { Field, themeVars } from "./Field"
import logo from "../assets/yanji.svg"

const modes = ["entity", "paper", "topic"]

function Entry({ hit, open }) {
  return (
    <Button
      variant="ghost"
      className="flex w-full gap-3 items-center rounded-xl py-3 px-3 text-left h-auto whitespace-normal"
      onClick={() => open(hit)}
    >
      <span className="flex-1 min-w-0 break-words">
        <strong className="text-[15px] font-semibold">
          {hit.entity.display_name || shortId(hit.entity)}
        </strong>
        <span className="block text-muted-foreground text-sm mt-1 font-normal">{hit.detail}</span>
      </span>
      <ChevronRight className="size-4 text-muted-foreground shrink-0" />
    </Button>
  )
}

function Paper({ work, t, open }) {
  const authors = work.authorships.filter((a) => a.author.id)
  return (
    <>
      <h2 className="font-bold text-2xl mb-3">{work.display_name}</h2>
      <p className="text-muted-foreground">
        {work.publication_year || "—"} · {t("by")} {work.cited_by_count} {t("times")}
      </p>
      <div className="flex gap-3 mt-3">
        <Button asChild variant="outline" size="sm">
          <a href={sourceLink(work)} rel="noopener noreferrer" target="_blank">
            {t("source")}
            <ArrowUpRight />
          </a>
        </Button>
        <CopyButton work={work} t={t} />
      </div>
      <Separator className="my-5" />
      <h3 className="text-lg font-semibold mb-3">{t("authors")}</h3>
      {work.is_authors_truncated && <Message>{t("truncated")}</Message>}
      {authors.length === 0 && <Message>{t("noAuthors")}</Message>}
      {authors.map(({ author, institutions }, i) => (
        <Entry
          key={author.id + i}
          hit={asHit(author, institutions?.map((n) => n.display_name).join(" / ") || shortId(author))}
          open={open}
        />
      ))}
    </>
  )
}

function ApiKey({ t, save, close, configured }) {
  const [key, setKey] = useState("")
  return (
    <Card className="mb-5 max-w-[728px] mx-auto">
      <CardContent>
        <label className="font-semibold text-base">
          OpenAlex {t("key")}
          <Input
            type="password"
            value={key}
            maxLength={256}
            autoComplete="off"
            spellCheck={false}
            className="my-2"
            placeholder={t("key")}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-2 items-center">
          <p className="text-sm text-muted-foreground mr-auto">{t("keyHint")}</p>
          {configured && (
            <Button variant="ghost" onClick={() => save("")}>
              {t("remove")}
            </Button>
          )}
          <Button variant="outline" onClick={close}>
            {t("cancel")}
          </Button>
          <Button disabled={!key.trim()} onClick={() => save(key.trim())}>
            {t("save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export function Panel({ t }) {
  const [mode, setMode] = useState(0)
  const [query, setQuery] = useState("")
  const [stack, setStack] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [settings, setSettings] = useState(false)
  const [apiKey, setApiKey] = useState("")
  const [dark, setDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches)
  const request = useRef(null)
  const retry = useRef(null)
  const viewport = useRef(null)
  const page = stack.at(-1)
  const home = !page
  const view = page?.view || 0
  const detail = !!(page?.hit || page?.paper)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0
  }, [page, loading, settings])

  function cancel() {
    request.current?.abort()
    request.current = null
    retry.current = null
    setLoading(false)
    setError("")
  }
  async function run(operation, replace = false) {
    cancel()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    try {
      if (!navigator.onLine) throw Error(t("offline"))
      const signal = forRequest(AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]), apiKey)
      const result = await operation(signal)
      if (!controller.signal.aborted)
        setStack((pages) => [...(replace ? pages.slice(0, -1) : pages).slice(-15), result])
    } catch (err) {
      if (!controller.signal.aborted) {
        retry.current = { operation, replace }
        setError(
          err?.message?.startsWith("OpenAlex") || err?.message?.includes("未找到")
            ? err.message
            : t("offline"),
        )
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setLoading(false)
      }
    }
  }
  function search() {
    const q = query.trim()
    if (!q) return
    const term = authorTerm(q, mode)
    setStack([])
    run(async (signal) => {
      const hits = await lookup(mode, q, signal, term)
      for (const hit of hits) {
        if (
          shortId(hit.entity).startsWith("A") &&
          term !== q &&
          hit.entity.display_name?.toLowerCase() === term.toLowerCase()
        )
          hit.localName = q
      }
      return { hits, term: queryTerm(term), query: q, mode }
    })
  }
  function show(hit, recent = false, view = 0, replace = false) {
    cancel()
    if (hit.paper) {
      setStack((pages) => [...pages.slice(-15), { paper: hit.paper }])
      return
    }
    run(async (signal) => ({ hit, view, ...(await publications(hit, signal, recent)) }), replace)
  }
  function back() {
    cancel()
    setSettings(false)
    setStack((pages) => pages.slice(0, -1))
    const prev = stack.at(-2)
    if (prev?.hits) {
      setQuery(prev.query)
      setMode(prev.mode)
    }
  }
  function reset() {
    cancel()
    setSettings(false)
    setStack([])
    setQuery("")
    setMode(0)
  }
  function change(v) {
    cancel()
    setStack((pages) => [...pages.slice(0, -1), { ...page, view: v }])
  }
  const open = (hit) => show(hit)
  const term = queryTerm(authorTerm(query, mode))
  const navigation = page?.hit ? (
    <Switch labels={["tracks", "network"]} t={t} value={view} onChange={change} />
  ) : null
  return (
    <div
      className="traca-root"
      style={{ height: "100%", width: "100%", minWidth: 0, minHeight: 0, ...themeVars(dark) }}
    >
      <section
        className={
          "traca bg-background text-foreground" +
          (dark ? " traca-night" : "") +
          (page?.hit ? " research-mode" : "")
        }
        ref={viewport}
        aria-label={t("title")}
      >
        <style>{TRACA_STYLES}</style>
        <div className="stage">
          {home && <Field dark={dark} />}
          <header className="bar">
            <button className="flex gap-2 items-center shrink-0" aria-label={t("home")} onClick={reset}>
              <img src={logo} className="size-9" alt="" />
              <strong className="text-2xl font-bold tracking-tight">Traca</strong>
              {t("title") === "研迹" && (
                <span className="wide text-lg font-medium text-muted-foreground">研迹</span>
              )}
            </button>
            {navigation && <div className="page-nav">{navigation}</div>}
            <div className="flex items-center gap-1">
              <Button variant="ghost" onClick={() => setSettings(!settings)}>
                {t(apiKey ? "saved" : "key")}
              </Button>
              {!home && (
                <Button variant="ghost" onClick={back}>
                  <ArrowLeft />
                  {t("back")}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("theme")}
                title={t("theme")}
                onClick={() => setDark(!dark)}
              >
                {dark ? <Sun /> : <Moon />}
              </Button>
            </div>
          </header>
          <main className={home ? "intro" : page?.hit ? "page research" : "page"}>
            {settings && (
              <ApiKey
                t={t}
                save={(v) => {
                  setApiKey(v)
                  setSettings(false)
                }}
                close={() => setSettings(false)}
                configured={!!apiKey}
              />
            )}
            {home && !settings && (
              <div className="welcome">
                <h1>
                  {t("lead")}
                  <span className="text-primary">{t("focus")}</span>
                </h1>
                <p>{t("subtitle")}</p>
              </div>
            )}
            {!detail && (
              <>
                <div className="flex justify-center mb-3">
                  <Switch
                    t={t}
                    labels={modes}
                    value={mode}
                    onChange={(v) => {
                      cancel()
                      setMode(v)
                      setStack([])
                    }}
                  />
                </div>
                <form
                  className="search-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    search()
                  }}
                >
                  <Search className="size-[21px] text-muted-foreground shrink-0" />
                  <Input
                    type="search"
                    autoComplete="off"
                    aria-label={t(modes[mode])}
                    value={query}
                    maxLength={500}
                    placeholder={t(modes[mode] + "Hint")}
                    onChange={(e) => {
                      cancel()
                      setQuery(e.target.value)
                    }}
                  />
                  <Button type="submit" aria-label={t("search")} disabled={loading}>
                    {t("search")}
                  </Button>
                </form>
                {home && !loading && !error && (
                  <p className="mt-3 text-center text-sm text-muted-foreground">
                    {term !== query.trim() ? t("term") + " · " + term : t("available")}
                  </p>
                )}
              </>
            )}
            {error && (
              <div className="flex items-center justify-center gap-2 mt-3 bg-card rounded-xl">
                <Message alert>{error}</Message>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const task = retry.current
                    if (task) run(task.operation, task.replace)
                  }}
                >
                  {t("retry")}
                </Button>
              </div>
            )}
            {loading ? (
              <div className="space-y-3 mt-3 bg-card rounded-xl px-5 pb-4">
                <div className="flex justify-between items-center">
                  <Message>{t("loading")}</Message>
                  <Button size="sm" variant="ghost" onClick={cancel}>
                    {t("cancel")}
                  </Button>
                </div>
                <Skeleton className="w-3/4 h-5" />
                <Skeleton className="w-1/2 h-4" />
              </div>
            ) : page?.hits ? (
              <Card className="mt-3">
                <CardContent>
                  <h2 className="text-lg font-semibold mb-2">
                    {page.query} · {page.hits.length} {t("results")}
                  </h2>
                  {page.query !== page.term && (
                    <p className="text-sm text-primary mb-2">
                      {t("term")} · {page.term}
                    </p>
                  )}
                  {page.hits[0]?.partial && <Message>{t("partial")}</Message>}
                  {!page.hits.length && <Message>{t("noResults")}</Message>}
                  {page.hits.map((hit) => (
                    <Entry key={hit.entity.id} hit={hit} open={open} />
                  ))}
                </CardContent>
              </Card>
            ) : page?.paper ? (
              <Paper work={page.paper} open={open} t={t} />
            ) : page?.hit ? (
              <Profile
                key={page.hit.entity.id + page.recent + view}
                page={page}
                open={open}
                t={t}
                update={(h, r, v) => show(h, r, v, true)}
                view={view}
              />
            ) : null}
          </main>
        </div>
      </section>
    </div>
  )
}
