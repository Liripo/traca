import { useState } from "react"
import { ArrowRight, ArrowUpRight, Search } from "lucide-react"
import { Button, Card, CardContent, Input, Message, SourceLabel } from "./Controls"
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs"
import { orcidId, sourceLink } from "./analysis.mjs"

const includes = (text, term) => text && String(text).toLowerCase().includes(term)
const paperMatches = (paper, term) =>
  [paper.display_name, paper.venue, paper.doi, paper.publication_year].some((s) =>
    includes(s, term),
  )

function matches(row, term) {
  return (
    !term ||
    [row.author.orcid, ...row.institutions, ...row.coauthors].some((s) => includes(s, term)) ||
    row.papers.some((paper) => paperMatches(paper, term))
  )
}

function Evidence({ row, t, manual, term }) {
  const paper = (term && row.papers.find((p) => paperMatches(p, term))) || row.papers[0]
  const firstMatch = (items) => {
    const values = [...items]
    if (term) values.sort((a, b) => Number(includes(b, term)) - Number(includes(a, term)))
    return values
  }
  const orgs = firstMatch(row.institutions)
  const others = firstMatch(row.coauthors).slice(0, 3).join(", ")
  if (manual) {
    return (
      <span className="manual-evidence">
        <strong>{paper.display_name}</strong>
        {orgs.length > 0 && <span>{orgs.join(" · ")}</span>}
        <small>{[paper.publication_year, paper.venue, others].filter(Boolean).join(" · ")}</small>
        {row.ambiguous && <small>{t("sameByline")}</small>}
      </span>
    )
  }
  return (
    <>
      <span className="author-byline">
        <strong>{row.author.display_name}</strong>
        <small>{row.author.orcid}</small>
      </span>
      <span className="candidate-affiliation" title={orgs.join(" · ")}>
        {orgs[0] || t("noAffiliation")}
        {orgs.length > 1 && <span className="org-count">+{orgs.length - 1}</span>}
        {others && (
          <small>
            {t("coauthors")} · {others}
          </small>
        )}
        {row.ambiguous && <small>{t("sameByline")}</small>}
      </span>
      <span className="candidate-work">
        {paper.display_name}
        <small>{[paper.publication_year, paper.venue].filter(Boolean).join(" · ")}</small>
      </span>
    </>
  )
}

export function AuthorPicker({ page, t, choose, refine }) {
  const { groups, pending, matched, sample } = page.review
  const [filter, setFilter] = useState(page.draft?.filter || "")
  const [tab, setTab] = useState(page.draft?.tab || (groups.length ? "ids" : "pending"))
  const [selected, setSelected] = useState(page.draft?.selected || new Set())
  const term = filter.trim().toLowerCase()
  const identified = groups.filter((row) => matches(row, term))
  const unassigned = pending.filter((row) => matches(row, term))
  const manual = tab === "pending"
  const rows = manual ? unassigned : identified
  const draft = { filter, tab, selected }
  function toggle(id) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }
  return (
    <div className="author-picker">
      <header className="review-header">
        <div>
          <span className="page-caption">{t("reviewAuthor")}</span>
          <SourceLabel t={t} source={page.source} />
        </div>
        <h1>
          {page.query}
          {page.term !== page.query && <span>{page.term}</span>}
        </h1>
        <p aria-live="polite">
          {t(page.affiliation ? "reviewScoped" : "reviewHelp")
            .replace("{sample}", String(sample))
            .replace("{matched}", String(matched))
            .replace("{org}", () => page.affiliation)}
          {page.supplement && <span className="ml-2">{t("reviewLoading")}</span>}
          {page.partialAuthors && <span className="ml-2">{t("reviewPartial")}</span>}
        </p>
      </header>
      <div className="candidate-toolbar">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList aria-label={t("reviewAuthor")}>
            <TabsTrigger value="ids" disabled={!groups.length}>
              {t("reviewIds")} <span>{identified.length}</span>
            </TabsTrigger>
            <TabsTrigger value="pending" disabled={!pending.length}>
              {t("reviewPending")} <span>{unassigned.length}</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <form
          className="refine-query"
          onSubmit={(e) => {
            e.preventDefault()
            if (term) refine(draft)
          }}
        >
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground pointer-events-none" />
            <Input
              type="search"
              className="pl-9 h-10 bg-card shadow-none rounded-lg"
              aria-label={t("reviewFilter")}
              placeholder={t("reviewFilter")}
              value={filter}
              onChange={(e) => {
                const next = e.target.value
                const q = next.trim().toLowerCase()
                setFilter(next)
                if (
                  q &&
                  !(manual ? pending : groups).some((row) => matches(row, q)) &&
                  (manual ? groups : pending).some((row) => matches(row, q))
                )
                  setTab(manual ? "ids" : "pending")
              }}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            className="h-10 rounded-lg bg-card text-primary shadow-none"
            disabled={!term}
          >
            {t(orcidId(filter) ? "onlineOrcid" : "onlineAffiliation")}
          </Button>
        </form>
      </div>
      <Card className="candidates-card">
        <CardContent>
          {manual && (
            <div className="sticky top-0 z-10 bg-card pb-3 pt-2 border-b flex flex-wrap items-center gap-2">
              <p className="text-sm text-muted-foreground w-full">{t("reviewManual")}</p>
              <span className="text-sm font-medium mr-auto" aria-live="polite">
                {t("checked")} {selected.size} {t("papers")}
                {selected.size > 100 && (
                  <span className="ml-2 text-destructive">{t("reviewLimit")}</span>
                )}
              </span>
              {term && rows.length > 1 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setSelected(new Set([...selected, ...rows.map((r) => r.papers[0].id)]))
                  }
                >
                  {t("selectMatches")}
                </Button>
              )}
              {selected.size > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                  {t("uncheck")}
                </Button>
              )}
              <Button
                size="sm"
                disabled={!selected.size || selected.size > 100}
                onClick={() => choose(null, draft)}
              >
                {t("showProfile")}
              </Button>
            </div>
          )}
          {!rows.length && <Message>{t(term ? "reviewNoMatch" : "noMatch")}</Message>}
          {!manual && rows.length > 0 && (
            <div className="candidate-head">
              <span>{t("author")} / ORCID</span>
              <span>{t("bylineInstitutions")}</span>
              <span>{t("samplePaper")}</span>
            </div>
          )}
          <div className="divide-y">
            {rows.map((row) => {
              const work = row.papers[0]
              if (manual)
                return (
                  <div key={work.id} className="flex items-center gap-3 hover:bg-muted px-2">
                    <label className="flex-1 min-w-0 flex cursor-pointer items-start gap-4 py-4">
                      <input
                        className="size-4 mt-1 shrink-0 accent-primary"
                        type="checkbox"
                        checked={selected.has(work.id)}
                        onChange={() => toggle(work.id)}
                      />
                      <Evidence row={row} t={t} term={term} manual />
                    </label>
                    <a
                      className="inline-flex items-center gap-1 text-primary text-xs hover:underline"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={sourceLink(work)}
                    >
                      DOI
                      <ArrowUpRight className="size-3" />
                    </a>
                  </div>
                )
              return (
                <button
                  key={row.author.id}
                  type="button"
                  className="author-candidate"
                  onClick={() => choose(row.author, draft)}
                >
                  <Evidence row={row} t={t} term={term} />
                  <span className="row-action" title={t("showProfile")}>
                    <span className="sr-only">{t("showProfile")}</span>
                    <ArrowRight size={16} />
                  </span>
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
