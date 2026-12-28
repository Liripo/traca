import test from "node:test"
import assert from "node:assert/strict"
import { apply } from "../index.js"
import { classificationInput, classificationScopes, reviewChanges, withSuggestions } from "../ai.mjs"
import { analyzeDirections } from "../../skills/traca/scripts/alex.ts"
import { directionLabel, timeline } from "../analysis.mjs"
import { exploreSample } from "../exploration.mjs"
import { en, zh } from "../strings.mjs"

const works = [
  "Shore habitats",
  "Polar winds at sea",
  "Polar winds in winter",
  "River fauna",
  "Coral growth",
].map((display_name, i) => ({
  display_name,
  id: "W" + i,
  publication_year: 2019 + i,
  authorships: [{ author: { display_name: "Private author" } }],
  doi: "private",
  primary_topic: i === 0 ? { display_name: "Ecology" } : undefined,
}))
const base = analyzeDirections(works)
const model = { provider: "fixture", model: "mock" }
const owner = { principal: { kind: "owner" } }
const pending = classificationInput(works, base, "aiPending", "zh")
const input = { ...pending, ...model }
const proposals = [{ name: "Ecology", reason: "标题都涉及生物栖息地。", ids: [4, 5] }]
const translate = (k) => zh[k]

test("classification uses only requested titles, labels and ephemeral ids", () => {
  assert.deepEqual(classificationScopes(works, base), [
    ["aiPending", 2],
    ["aiMissing", 4],
    ["aiAll", 5],
  ])
  assert.deepEqual(pending.papers, [
    { id: 4, title: "River fauna" },
    { id: 5, title: "Coral growth" },
  ])
  assert.doesNotMatch(JSON.stringify(input), /private|authorships|doi|W0|W4|Shore habitats/i)
  assert.deepEqual(
    classificationInput(works, base, "aiMissing", "en").papers.map((p) => p.id),
    [2, 3, 4, 5],
  )
  assert.equal(classificationInput(works, base, "aiAll", "en").papers[0].source, "Ecology")
  assert.throws(() => reviewChanges([{ ...proposals[0], ids: [1] }], pending, works, base))
})

test("suggestions merge into an existing group without relabeling the source or mutating the original", () => {
  const changes = reviewChanges(proposals, pending, works, base)
  assert.equal(base.byPaper.get(works[3]).origin, "unclassified")
  const revised = withSuggestions(base, changes)
  assert.equal(revised.byPaper.get(works[3]), revised.byPaper.get(works[0]))
  assert.equal(revised.count, 2)
  const group = revised.byPaper.get(works[3])
  assert.equal(directionLabel(group, translate, works[0]), "来源主题 · Ecology")
  assert.equal(directionLabel(group, translate, works[3]), "AI 归类 · Ecology")
  assert.equal(group.ai.get(works[3]).reason, proposals[0].reason)
  assert.equal(timeline(works, 1, revised.groups).rows.flatMap((r) => r.works).length, works.length)
  assert.deepEqual(exploreSample(works, revised, [], { name: "Ecology" }).evidence, [
    works[0],
    works[3],
    works[4],
  ])
  assert.equal(withSuggestions(base, null), base)
  assert.equal(base.byPaper.get(works[0]).works.length, 1)
})

test("source topics survive explicit subdivision and skipped changes keep their old group", () => {
  const data = classificationInput(works, base, "aiAll", "zh")
  const changes = reviewChanges(
    [...proposals, { name: "Shore environment", reason: "标题涉及海岸栖息地。", ids: [1] }],
    data,
    works,
    base,
  )
  const revised = withSuggestions(base, changes.slice(1))
  assert.equal(revised.byPaper.get(works[0]).name, "Shore environment")
  assert.equal(revised.byPaper.get(works[0]).ai.get(works[0]).source, "Ecology")
  assert.equal(revised.byPaper.get(works[3]).origin, "unclassified")
  assert.equal(works[0].primary_topic.display_name, "Ecology")
  assert.equal(reviewChanges([{ ...proposals[0], ids: [1] }], data, works, base).length, 0)
})

test("a non-English source stays separate from the English label across views", () => {
  const paper = { ...works[0], primary_topic: { display_name: "生态学" } }
  const papers = [paper]
  const initial = analyzeDirections(papers)
  const data = classificationInput(papers, initial, "aiAll", zh.languageCode)
  const reason = "研究海岸沿线的栖息地。"
  const name = "Coastal Habitats"
  const changes = reviewChanges([{ name, reason, ids: [1] }], data, papers, initial)
  const revised = withSuggestions(initial, changes)
  const group = revised.byPaper.get(paper)
  assert.equal(changes[0].name, name)
  assert.equal(timeline(papers, 1, revised.groups).rows[0].name, name)
  assert.equal(directionLabel(group, translate, paper), "AI 归类 · Coastal Habitats")
  assert.deepEqual(group.ai.get(paper), { reason, source: "生态学" })
  assert.deepEqual(exploreSample(papers, revised, [], { name }).evidence, papers)
  assert.equal(initial.byPaper.get(paper).name, "生态学")
})

test("mixed-language names and mismatched explanations cannot replace the sample", () => {
  for (const [language, name, reason] of [
    ["zh", "生态学", "研究生态系统。"],
    ["zh", "Ecology · 生态学", "研究生态系统。"],
    ["zh", "Ecology", "A shared habitat."],
    ["en", "Ecology", "研究生态系统。"],
  ]) {
    assert.throws(
      () => reviewChanges([{ name, reason, ids: [4] }], { ...pending, language }, works, base),
      /language/,
    )
  }
  const name = "α-Diversity"
  assert.equal(
    reviewChanges([{ name, reason: "标题都包含 α 多样性。", ids: [4] }], pending, works, base)[0].name,
    name,
  )
  assert.equal(base.byPaper.get(works[3]).origin, "unclassified")
})

function host(response, finish = "stop") {
  let handler, dispose
  const requests = []
  const llm = {
    async prepareCall(route, signal, configure) {
      const config = {
        ...route,
        ...configure({}, { reasoning: { efforts: [{ id: "low" }] }, maxTokens: 4000 }),
      }
      return {
        config,
        async *stream(options) {
          requests.push(options)
          const raw = typeof response === "function" ? await response(signal) : response
          yield { type: "reasoning-delta", index: 0, text: "never display this" }
          yield { type: "text-delta", index: 1, text: raw }
          yield { type: "block-end", index: 1, block: { type: "text", text: raw } }
          yield { type: "finish", reason: { kind: finish } }
        },
      }
    },
  }
  const services = { agentDefaultModel: { currentSelection: () => model }, llm }
  apply({
    inject(_keys, cb) {
      cb({
        connection: {
          rpc: {
            handle(channel, fn) {
              assert.equal(channel, "/traca")
              handler = fn
            },
          },
        },
        get: (key) => services[key],
        effect(fn) {
          dispose = fn()
        },
      })
    },
  })
  return {
    requests,
    services,
    dispose,
    send: (method = "classify", payload = input, peer = owner, signal = new AbortController().signal) =>
      handler(method, payload, signal, peer),
  }
}

test("DSH requests English names with explanations in the interface language", async () => {
  for (const [locale, reason, expected] of [
    [zh, "论文都研究生物栖息地。", "Simplified Chinese"],
    [en, "Both titles describe habitats.", "English"],
  ]) {
    const session = host(JSON.stringify({ groups: [{ ...proposals[0], reason }] }))
    const data = classificationInput(works, base, "aiPending", locale.languageCode)
    const result = await session.send("classify", { ...data, ...model })
    assert.equal(session.requests.length, 1)
    const { system } = session.requests[0]
    assert.ok(system.includes('every "name" in English only'))
    assert.ok(system.includes('each "reason" in ' + expected))
    const changes = reviewChanges(result.value, data, works, base)
    assert.equal(changes[0].name, "Ecology")
    assert.equal(withSuggestions(base, changes).byPaper.get(works[4]).ai.get(works[4]).reason, reason)
  }
})

test("DSH receives one tool-free request only on classification and ignores extraneous payload fields", async () => {
  const session = host("```json\n" + JSON.stringify({ groups: proposals }) + "\n```")
  assert.deepEqual((await session.send("model")).value, model)
  assert.equal(session.requests.length, 0)
  assert.deepEqual(
    (await session.send("classify", { ...input, chat: "not forwarded", tools: ["shell"] })).value,
    proposals,
  )
  assert.equal(session.requests.length, 1)
  const [options] = session.requests
  assert.equal(options.tools, undefined)
  assert.equal(options.maxTokens, 4000)
  assert.equal(options.reasoningEffort, "low")
  assert.equal(options.messages.length, 1)
  assert.deepEqual(JSON.parse(options.messages[0].content[0].text), {
    papers: pending.papers,
    directions: pending.directions,
  })
})

test("host restricts identity, selected model and request size before inference", async () => {
  const session = host("")
  assert.equal(
    (await session.send("classify", input, { principal: { kind: "guest" } })).error.code,
    "forbidden",
  )
  assert.equal((await session.send("other")).error.code, "forbidden")
  assert.equal((await session.send("classify", { ...input, model: "other" })).error.code, "changed")
  assert.equal(
    (await session.send("classify", { ...input, papers: Array(101).fill(input.papers[0]) })).ok,
    false,
  )
  session.services.llm = null
  assert.equal((await session.send("model")).error.code, "unavailable")
  assert.equal(session.requests.length, 0)
})

test("invalid, duplicate, unsolicited and incomplete model replies never change the chart", async () => {
  for (const raw of [
    "non-json",
    JSON.stringify({ groups: [...proposals, ...proposals] }),
    JSON.stringify({ groups: [{ name: "outside scope", ids: [1], reason: "unsupported" }] }),
  ]) {
    assert.equal((await host(raw).send()).error.code, "invalid")
  }
  assert.equal((await host(JSON.stringify({ groups: proposals }), "max-tokens").send()).ok, false)
  const secret = await host(() => {
    throw Error("private provider data")
  }).send()
  assert.equal(secret.ok, false)
  assert.doesNotMatch(JSON.stringify(secret), /private provider data/)
})

test("one active request per plugin, cancelled on caller abort or host unload", async () => {
  for (const source of ["abort", "unload"]) {
    const controller = new AbortController()
    const session = host(
      (signal) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
        ),
    )
    const task = session.send("classify", input, owner, controller.signal)
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal((await session.send()).error.code, "busy")
    if (source === "abort") controller.abort()
    else session.dispose()
    assert.equal((await task).ok, false)
    assert.ok(session.requests[0].signal.aborted)
  }
})
