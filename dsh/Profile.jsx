import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { ArrowDown, ArrowUp, ArrowUpRight, Check, Copy, X } from "lucide-react"
import { Button, Card, CardContent, Message, SourceLabel } from "./Controls"
import { PaperTable } from "./PaperTable"
import { Timeline } from "./Charts"
import { Network } from "./Network"
import { exploreSample } from "./exploration.mjs"
import { withSuggestions } from "./ai.mjs"
import { shortId, analyzeDirections, relations } from "../skills/traca/scripts/alex.ts"
import { sourceLink, citation, orcidId } from "./analysis.mjs"
import { authorAffiliations } from "./institutions.mjs"

function Identity({ hit, papers, count, t }) {
  const years = papers.map((w) => w.publication_year).filter(Boolean)
  const range = years.length
    ? [...new Set([Math.min(...years), Math.max(...years)])].join(" – ")
    : "—"
  const id = shortId(hit.entity)
  const orcid = orcidId(hit.entity.orcid)
  const affiliations = useMemo(
    () =>
      hit.bylineNames
        ? hit.bylineNames.map((name) => ({ name, years: [] }))
        : authorAffiliations(hit.entity, hit.affiliation),
    [hit],
  )
  const [expanded, setExpanded] = useState(false)
  const primary = hit.affiliation || affiliations[0]?.name
  const details = hit.detail
    .split(/\s+·\s+/)
    .find((p) => p !== id && p !== "学者" && !p.endsWith("篇作品") && !p.startsWith("https:"))
  const name = hit.entity.display_name
  const second = hit.localName && hit.localName !== name
  return (
    <div className="identity">
      <div className="relative">
        <h1 title={name}>
          {second ? hit.localName : name}
          {second && <span title={t("english")}>{name}</span>}
        </h1>
        <div className="byline flex flex-wrap items-center gap-x-4 gap-y-1">
          {primary ? (
            <span className="break-words min-w-0" title={primary}>
              {primary}
            </span>
          ) : (
            !orcid && (
              <span className="break-words" title={hit.detail}>
                {hit.entity.source === "crossref"
                  ? t(
                      hit.entity.kind === "author"
                        ? "manualScope"
                        : hit.entity.kind === "topic"
                          ? "crossrefTitles"
                          : "crossrefAffiliation",
                    )
                  : details || id}
              </span>
            )
          )}
          {affiliations.length > 1 && (
            <button
              className="text-primary hover:underline"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {t("bylineInstitutions")} {expanded ? "▴" : "▾"}
            </button>
          )}
          {orcid && (
            <a
              className="shrink-0"
              href={"https://orcid.org/" + orcid}
              target="_blank"
              rel="noopener noreferrer"
            >
              ORCID {orcid} <ArrowUpRight size={13} />
            </a>
          )}
          <a
            className="shrink-0"
            href={sourceLink(hit.entity)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <SourceLabel t={t} source={hit.entity.source} /> <ArrowUpRight size={13} />
          </a>
        </div>
        {expanded && (
          <div className="bg-card border rounded-lg mt-3 p-3 text-sm max-h-52 overflow-y-auto">
            {affiliations.map(({ name, years }) => (
              <div key={name} className="flex flex-wrap gap-x-3 justify-between py-1">
                <span className="break-words min-w-0">{name}</span>
                <span className="text-muted-foreground text-xs">{years.join(", ")}</span>
              </div>
            ))}
          </div>
        )}
        <div className="stats">
          <span>
            <b>{range}</b>
            {t("years")}
          </span>
          <span>
            <b>{papers.length}</b>
            {t(hit.entity.source === "crossref" ? "records" : "papers")}
          </span>
          <span>
            <b>{count}</b>
            {t("directions")}
          </span>
        </div>
      </div>
    </div>
  )
}

export function CopyButton({ work, t }) {
  const [status, setStatus] = useState("")
  async function copy() {
    try {
      await navigator.clipboard.writeText(citation(work))
      setStatus("copied")
    } catch {
      setStatus("failed")
    }
  }
  return (
    <Button variant="ghost" size="sm" title={t("copy")} onClick={copy} onBlur={() => setStatus("")}>
      {status === "copied" ? <Check /> : <Copy />}
      {t(status || "copy")}
    </Button>
  )
}

export function Profile({ page, t, open, update, edit, rpc }) {
  const { hit, papers, total, recent, track, nodeId } = page
  const unclassified = t("unclassified")
  const base = useMemo(() => analyzeDirections(papers, unclassified), [papers, unclassified])
  const directions = useMemo(() => withSuggestions(base, page.ai), [base, page.ai])
  const edges = useMemo(() => relations(papers, hit.entity, 0), [papers, hit.entity])
  const network = useRef(null)
  const expanded = !!page.expanded
  const previous = useRef(expanded)
  useLayoutEffect(() => {
    if (expanded === previous.current) return
    previous.current = expanded
    if (expanded) network.current.scrollIntoView({ block: "start", behavior: "instant" })
    else network.current.closest(".traca").scrollTop = 0
  }, [expanded])
  const timeline = useRef(null)
  const records = useRef(null)
  function jump(name) {
    const target = { network, timeline, papers: records }[name].current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    })
  }
  const { links, selected, groups, related, evidence, trackPapers } = useMemo(
    () => exploreSample(papers, directions, edges, track, nodeId),
    [papers, directions, edges, track, nodeId],
  )
  const label = [track?.label, selected?.node.display_name].filter(Boolean).join(" · ")
  function select(changes) {
    edit({ paperQuery: "", limit: 8, ...("track" in changes && { nodeOffset: 0 }), ...changes })
  }
  const alternate = page.source === "crossref"
  const description = alternate
    ? t(page.manual ? "manualScope" : hit.entity.orcid ? "idScope" : "crossrefSummary")
    : t(total === papers.length ? "allPapers" : recent ? "latest" : "top")
        .replace("{count}", String(papers.length))
        .replace("{total}", total.toLocaleString(t("languageCode")))
  return (
    <>
      <section
        className="profile-block overview"
        tabIndex={-1}
        ref={network}
        data-expanded={expanded}
        aria-label={t("network")}
      >
        <Identity hit={hit} papers={papers} count={directions.count} t={t} />
        {papers.length > 0 ? (
          <Card className="chart-card">
            <CardContent>
              {track && (
                <div className="active-filters">
                  <button onClick={() => select({ track: null })}>
                    {track.label} <X size={14} />
                  </button>
                  <span>
                    {evidence.length} {t("papers")}
                  </span>
                </div>
              )}
              <Network
                center={hit.entity}
                sampleSize={trackPapers.length}
                links={links}
                selected={selected}
                select={(edge, offset) =>
                  select({
                    nodeId: edge?.node.id === nodeId ? null : edge?.node.id,
                    ...(offset != null && { nodeOffset: offset }),
                  })
                }
                byPaper={directions.byPaper}
                t={t}
                page={page}
                edit={edit}
                open={open}
                jump={jump}
                expand={() => edit({ expanded: !expanded })}
                expanded={expanded}
              />
              {(!selected || !links.length) && (
                <div className="network-note">
                  <span>{t("notWork")}</span>
                  <button onClick={() => jump("timeline")}>
                    {t("tracks")} <ArrowDown />
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Message>{t("noPapers")}</Message>
        )}
      </section>
      {papers.length > 0 && (
        <section className="profile-block" tabIndex={-1} ref={timeline} aria-label={t("tracks")}>
          <Card className="chart-card">
            <CardContent>
              {label && (
                <div className="active-filters">
                  {selected && (
                    <button onClick={() => select({ nodeId: null })}>
                      {selected.node.display_name} <X size={14} />
                    </button>
                  )}
                  {track && (
                    <button onClick={() => select({ track: null })}>
                      {track.label} <X size={14} />
                    </button>
                  )}
                  <span>
                    {evidence.length} {t("papers")}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => jump("network")}>
                    {t("network")} <ArrowUp />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => jump("papers")}>
                    {t("seePapers")} <ArrowDown />
                  </Button>
                </div>
              )}
              <Timeline
                rpc={rpc}
                papers={papers}
                base={base}
                active={page.ai}
                related={related}
                groups={groups}
                byPaper={directions.byPaper}
                interval={page.interval}
                edit={select}
                filter={track}
                pick={(track) => select({ track })}
                t={t}
                open={open}
              />
            </CardContent>
          </Card>
        </section>
      )}
      <section className="profile-block" ref={records} tabIndex={-1} aria-label={t("papers")}>
        <div className="sample-info">
          <p>
            <strong>{alternate ? "Crossref" : "OpenAlex"}</strong>
            {description}{" "}
            {papers.some((w) => w.is_authors_truncated) && t("truncated")}
          </p>
          <div className="flex items-center gap-2">
            {!alternate && (
              <Button
                className="text-primary"
                variant="link"
                size="sm"
                onClick={() => update(hit, !recent)}
              >
                {t(recent ? "cited" : "recent")}
              </Button>
            )}
            {!!papers.length && (
              <Button
                className="text-primary"
                size="sm"
                variant="ghost"
                onClick={() => jump("network")}
              >
                {t("network")} <ArrowUp />
              </Button>
            )}
          </div>
        </div>
        <PaperTable
          works={evidence}
          byPaper={directions.byPaper}
          filter={label ? { label } : null}
          clear={() => select({ track: null, nodeId: null })}
          t={t}
          open={open}
          page={page}
          edit={edit}
        />
      </section>
    </>
  )
}
