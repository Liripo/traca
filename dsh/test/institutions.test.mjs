import test from "node:test"
import assert from "node:assert/strict"
import { planSearch, searchPage } from "../search.mjs"
import {
  atInstitution,
  resolveInstitution,
  affiliationMatches,
  authorAffiliations,
} from "../institutions.mjs"
import { crossref, refineAuthor } from "../crossref.mjs"

const mockOrg = (id, name, alias) => ({
  id: "https://ror.org/" + id,
  names: [
    { value: name, types: ["ror_display"] },
    { value: alias, types: ["acronym"] },
    { value: "示例研究院", types: ["label"], lang: "zh" },
  ],
})
const a = mockOrg("01abcde23", "Northern Institute", "NRI")
const b = mockOrg("02abcde34", "New Research Initiative", "NRI")
const input = planSearch({ query: "Test Author @ NRI" })

test("a short Chinese institution name ranks its longer traditional spelling first and stays a choice", async () => {
  const campus = mockOrg("03abcde12", "Harbour University", "HU")
  campus.names[2].value = "海港科技大學"
  const read = async () => ({ items: [a, b, campus] })
  const short = await resolveInstitution(planSearch({ query: "Sample Author 科技大学" }).scope, read)
  assert.equal(short.choices[0].id, campus.id)
  assert.equal(short.choices.length, 3)
  const full = await resolveInstitution(planSearch({ query: "Sample Author 海港科技大学" }).scope, read)
  assert.equal(full.organization.id, campus.id)
  assert.equal(full.affiliation, "Harbour University")
})

test("current, recurring affiliations come first unless the user searched for another affiliation", () => {
  const [a, b, c] = ["River College", "Delta Institute", "City College"].map((display_name) => ({
    display_name,
  }))
  const author = {
    last_known_institutions: [a, b],
    affiliations: [
      { institution: a, years: [2025, 2025] },
      { institution: c, years: [2018, 2019, 2020] },
      { institution: b, years: [2023, 2025] },
    ],
  }
  const rows = authorAffiliations(author)
  assert.deepEqual(
    rows.map((row) => row.name),
    [b.display_name, a.display_name, c.display_name],
  )
  assert.deepEqual(rows[0].years, [2025, 2023])
  assert.equal(authorAffiliations(author, c.display_name)[0].name, c.display_name)
  assert.equal(author.last_known_institutions[0], a)
})
const directory = async (url) => {
  const req = new URL(url)
  assert.equal(req.host, "api.ror.org")
  assert.deepEqual([...req.searchParams], [["query", "NRI"]])
  return { items: [a] }
}

test("affiliation shortcuts, ordinary names and identifiers stay distinct", () => {
  for (const query of ["Test Author @ NRI", "Test Author NRI", "NRI Test Author", "Test Author + NRI"]) {
    assert.deepEqual(planSearch({ query }).scope, input.scope)
  }
  const explicit = planSearch({ kind: "author", query: "Test Author", affiliation: "NRI" })
  assert.deepEqual(explicit.scope, input.scope)
  const zh = planSearch({ query: "拼音测试 示例研究院" })
  assert.equal(zh.scope.term, "Yinceshi Pin")
  assert.equal(zh.scope.affiliation, "示例研究院")
  for (const query of [
    "Test Author",
    "SAMPLE AUTHOR",
    "Another Author",
    "0000-0000-0000-0001",
    "10.1000/a+b",
    "RNA sequencing in single cells",
    "Design of DNA",
    "RNA DNA",
    "https://doi.org/10.1000/a@b",
  ]) {
    assert.ok(!planSearch({ query }).scope)
  }
  assert.equal(
    planSearch({ query: "Test Author @ Northern Institute" }).scope.affiliation,
    "Northern Institute",
  )
  assert.ok(!planSearch({ kind: "paper", query: "New Methods NRI" }).scope)
})

test("lookup resolves the institution only and scopes OpenAlex before limiting authors", async () => {
  const scope = await resolveInstitution(input.scope, directory)
  assert.equal(scope.affiliation, "Northern Institute")
  const page = await searchPage({ ...input, scope }, async (url) => {
    const q = new URL(url)
    assert.equal(q.pathname, "/authors")
    assert.equal(q.searchParams.get("filter"), "affiliations.institution.ror:" + a.id)
    assert.equal(q.searchParams.get("search"), "Test Author")
    return { results: [{ id: "A123", display_name: "Test Author" }] }
  })
  assert.equal(page.hits[0].entity.id, "A123")
})

test("ambiguous acronyms and fuzzy matches require a choice, not the first ROR hit", async () => {
  const result = await resolveInstitution(input.scope, async () => ({ items: [a, b] }))
  assert.equal(result.choices.length, 2)
  const second = atInstitution(result.spec, result.choices[1])
  assert.equal(second.organization.id, b.id)
  assert.equal(
    (await resolveInstitution(second, () => assert.fail())).affiliation,
    "New Research Initiative",
  )
  const fuzzy = await resolveInstitution({ ...input.scope, affiliation: "Northern" }, async () => ({
    items: [a],
  }))
  assert.equal(fuzzy.choices.length, 1)
  assert.equal(
    await resolveInstitution(input.scope, async () => {
      throw Error("API unavailable")
    }),
    input.scope,
  )
  await assert.rejects(
    resolveInstitution(input.scope, async () => {
      throw Error("Offline")
    }),
    /Offline/,
  )
})

test("the online refinement searches beyond the original sample and checks the author's own affiliation", async () => {
  const page = { term: "Test Author", query: "测试作者", review: { pending: [], groups: [] } }
  const spec = await resolveInstitution(refineAuthor(page, "NRI"), directory)
  const author = (given, org) => ({ given, family: "Author", affiliation: [{ name: org }] })
  const record = (id, ...author) => ({ DOI: "10.1234/" + id, title: ["Sample"], author })
  const result = await crossref(spec, async (url) => {
    const p = new URL(url).searchParams
    assert.equal(p.get("query.author"), "Test Author")
    assert.equal(p.get("query.affiliation"), "Northern Institute")
    return {
      message: {
        items: [
          record("own", author("Test", "Research Centre, NRI")),
          record("other", author("Test", "Different University"), author("Other", "Northern Institute")),
          record("byName", author("Test", "The Northern Institute")),
          record("reverse", {
            given: "Author",
            family: "Test",
            affiliation: [{ name: "Northern Institute" }],
          }),
        ],
      },
    }
  })
  assert.equal(result.review.matched, 2)
  assert.equal(result.review.pending.length, 2)
  assert.equal(affiliationMatches({ ror: b.id, display_name: "NRI" }, spec), false)
  assert.equal(affiliationMatches({ ror: a.id, display_name: "Local names" }, spec), true)
  assert.equal(affiliationMatches({ display_name: "XNRI" }, spec), false)
  assert.equal(refineAuthor(page, "0000-0000-0000-0001").orcid, "0000-0000-0000-0001")
})
