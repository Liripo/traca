// Only the organization field goes to ROR. Never send the author's name,
// paper filters or the full search text to the directory.
export function rorId(value) {
  const id =
    typeof value === "string" &&
    value.trim().match(/^(?:https?:\/\/ror\.org\/)?(0[a-z0-9]{6}\d{2})\/?$/i)
  return id ? "https://ror.org/" + id[1].toLowerCase() : null
}

const words = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("學", "学")
    .replaceAll("醫", "医")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the /, "")

// A matching institution comes first. Otherwise show the most recent bylines
// and break ties by the number of distinct years, not the API's array order.
export function authorAffiliations(author, preferred) {
  const names = new Map()
  function add(org, years = []) {
    const name = org?.display_name?.trim()
    if (!name) return
    if (!names.has(name)) names.set(name, new Set())
    for (const y of years || []) if (Number.isInteger(y) && y > 0) names.get(name).add(y)
  }
  for (const org of author.last_known_institutions || []) add(org)
  for (const item of author.affiliations || []) add(item.institution, item.years)
  return [...names]
    .map(([name, years]) => ({
      name,
      years: [...years].sort((a, b) => b - a),
    }))
    .sort(
      (a, b) =>
        Number(b.name === preferred) - Number(a.name === preferred) ||
        (b.years[0] || 0) - (a.years[0] || 0) ||
        b.years.length - a.years.length,
    )
}

export function affiliationMatches(institution, spec) {
  const { organization, affiliation } = spec
  if (organization && institution.ror) return organization.id === institution.ror
  const text = " " + words(institution.display_name) + " "
  return (organization?.names || [affiliation]).some((n) => {
    const key = words(n)
    return key.length >= 2 && text.includes(" " + key + " ")
  })
}

function fromRecord(record) {
  const id = rorId(record.id)
  const names = record.names?.filter((n) => n.value?.trim()) || []
  const display =
    names.find((n) => n.types?.includes("ror_display")) || names.find((n) => n.lang === "en") || names[0]
  if (!id || !display) return null
  const place = record.locations?.[0]?.geonames_details
  const detail = [
    names.find((n) => n.types?.includes("acronym"))?.value,
    names.find((n) => n.lang === "zh")?.value,
    place?.name,
    place?.country_name,
  ]
  return {
    id,
    display_name: display.value,
    names: names.map((n) => n.value),
    detail: [...new Set(detail.filter(Boolean))].join(" · "),
  }
}

export function atInstitution(spec, org) {
  return { ...spec, affiliation: org.display_name, organization: org }
}

export async function resolveInstitution(spec, read) {
  if (spec.raw || spec.organization || !spec.affiliation) return spec
  const input = spec.affiliation.trim()
  const id = rorId(input)
  const path = id ? "/" + id.split("/").pop() : "?query=" + encodeURIComponent(input)
  let response
  try {
    response = await read("https://api.ror.org/v2/organizations" + path)
  } catch (err) {
    if (err.name === "AbortError" || err.name === "TimeoutError" || err.message === "Offline") throw err
    // A directory outage must not prevent an ordinary affiliation search.
    return spec
  }
  const choices = (id ? [response] : response.items || []).map(fromRecord).filter(Boolean)
  const exact = choices.filter((org) =>
    id ? org.id === id : org.names.some((name) => words(name) === words(input)),
  )
  if (exact.length === 1) return atInstitution(spec, exact[0])
  if (!choices.length) return spec
  // A fuzzy match or a shared acronym needs confirmation, even if ranked first.
  const term = words(input)
  if (!exact.length && term) {
    const includes = (org) => org.names.some((n) => words(n).includes(term))
    choices.sort((a, b) => Number(includes(b)) - Number(includes(a)))
  }
  return { choices: exact.length ? exact : choices, spec }
}
