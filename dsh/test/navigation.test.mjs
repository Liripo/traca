import test from "node:test"
import assert from "node:assert/strict"
import { initialNavigation, navigate } from "../navigation.mjs"

const open = (state, page, replace = false) => navigate(state, { type: "open", page, replace })
const move = (state, index) => navigate(state, { type: "move", index })
const edit = (state, changes, supplement) => navigate(state, { type: "edit", changes, supplement })
const profile = { papers: [], nodeCount: { min: "2", max: "5" }, nodeOffset: 12 }
const paper = { paper: { id: "W1" } }

test("back, forward and home preserve visited pages and local filters", () => {
  const viewed = open(open(initialNavigation, profile), paper)
  const back = move(viewed, 1)
  assert.equal(back.pages[back.index - 1], profile)
  const filtered = edit(back, { graphCollapsed: true })
  assert.equal(move(filtered, 2).pages[1], paper)
  const home = move(filtered, 0)
  assert.equal(home.index, 0)
  assert.deepEqual(move(home, 1).pages[0], { ...profile, graphCollapsed: true })
  assert.equal(move(home, -1).index, 0)
  assert.equal(move(home, 12).index, 2)
  assert.equal(edit(home, { nodeId: "A1" }), home)
})

test("new destinations branch from the current page and replacements keep the same depth", () => {
  const viewed = open(open(initialNavigation, profile), paper)
  const other = { paper: { id: "W2" } }
  assert.deepEqual(open(move(viewed, 1), other).pages, [profile, other])
  assert.deepEqual(open(move(viewed, 0), other).pages, [other])
  assert.deepEqual(open(move(viewed, 1), other, true), { pages: [other], index: 1 })
  assert.deepEqual(viewed.pages, [profile, paper])
})

test("late author updates cannot overwrite another page and navigation stays bounded", () => {
  const supplement = {}
  const first = open(initialNavigation, { supplement })
  const second = open(first, profile)
  assert.equal(edit(second, { review: {} }, supplement), second)
  assert.equal(edit(move(second, 1), { review: true }, supplement).pages[0].review, true)
  let state = first
  for (let n = 1; n <= 20; n++) state = open(state, { n })
  assert.equal(state.index, 16)
  assert.equal(state.pages.length, 16)
  assert.equal(state.pages[0].n, 5)
})
