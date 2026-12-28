import { expect, open, test } from "nsh/test"

const topic = { display_name: "Single-cell studies", id: "https://openalex.org/T1", works_count: 2 }
const author = { display_name: "Test Researcher", id: "https://openalex.org/A1" }
const school = { display_name: "Test University", id: "https://openalex.org/I1", type: "education" }
const company = { display_name: "Test Company", id: "https://openalex.org/I2", type: "company" }
const work = {
  id: "https://openalex.org/W1",
  display_name: "Spatial transcriptomics",
  primary_topic: topic,
  publication_year: 2020,
  authorships: [
    { author, institutions: [school, company] },
    {
      author: { ...author, id: "https://openalex.org/A2", display_name: "Coauthor" },
      institutions: [school],
    },
  ],
  cited_by_count: 2,
}
const sample = {
  meta: { count: 2 },
  results: [
    work,
    {
      ...work,
      id: "https://openalex.org/W2",
      display_name: "Cell atlas",
      publication_year: 2021,
      authorships: [],
    },
  ],
}

test("方向查询、按年筛选与署名关系", async () => {
  const app = await open("./App.tsx", {
    width: 1280,
    height: 1000,
    network: {
      "https://api.openalex.org/topics*": { body: { results: [topic] } },
      "https://api.openalex.org/works*": { body: sample },
    },
  })
  await app.press("研究方向")
  await app.type("query", "单细胞")
  await app.submit("query")
  await app.waitFor(topic.display_name)
  expect(app.requests()[0].url).toContain("single-cell")
  await app.press(topic.display_name)
  await app.waitFor("学术轨迹")
  await app.press("Single-cell studies · 2020 · 1 篇")
  await app.waitFor("Single-cell studies · 2020 · 1 篇论文")
  await app.press("清除筛选")
  await app.press("每 2 年")
  await app.press("每 5 年")
  await app.press("按年")
  await app.press("关系网络")
  await app.waitFor("Test University · 1")
  await app.press("学校")
  await app.press("Test University · 1")
  await app.waitFor("Test University · 1 篇论文")
  await app.press("公司")
  await app.waitFor("Test Company · 1")
  await app.press("人物")
  await app.waitFor("Coauthor · 1")
  await app.press("全部")
  await app.press("返回")
  await app.waitFor("Single-cell studies")
})

test("无主题时按样本标题聚类，筛选单篇后保留原方向", async () => {
  const heritage = { ...topic, display_name: "Cultural heritage", works_count: 3 }
  const results = ["早期遗址陶器纹饰的变化", "陶器纹饰与区域交流", "典籍整理"].map(
    (display_name, i) => ({
      ...work,
      id: "https://openalex.org/W" + (i + 1),
      display_name,
      primary_topic: null,
      publication_year: 2021 + i,
    }),
  )
  const app = await open("./App.tsx", {
    width: 1280,
    height: 1000,
    network: {
      "https://api.openalex.org/topics*": { body: { results: [heritage] } },
      "https://api.openalex.org/works*": { body: { meta: { count: results.length }, results } },
    },
  })
  await app.press("研究方向")
  await app.type("query", "文化遗产")
  await app.submit("query")
  await app.waitFor(heritage.display_name)
  await app.press(heritage.display_name)
  await app.waitFor("学术轨迹")
  await app.press("陶器纹饰 · 2021 · 1 篇")
  await app.waitFor("陶器纹饰 · 2021 · 1 篇论文")
  await app.waitFor(results[0].display_name)
})

test("论文查询与作者跳转", async () => {
  const app = await open("./App.tsx", {
    width: 1040,
    height: 760,
    network: {
      "https://api.openalex.org/works?*": { body: sample },
      "https://api.openalex.org/works/*": { body: work },
    },
  })
  await app.press("论文")
  await app.type("query", "10.1000/test")
  await app.press("搜索")
  await app.waitFor(work.display_name)
  await app.press(work.display_name)
  await app.press("Test Researcher")
  await app.waitFor("学术轨迹")
  await app.press("研迹首页")
  await app.waitFor("搜索")
})

test("限流时显示重试，每次重新发出搜索", async () => {
  const app = await open("./App.tsx", { width: 1100, height: 780, network: { "*": { status: 429 } } })
  await app.press("切换主题")
  await app.press("API 密钥")
  await app.type("apiKey", "temporary-test")
  await app.press("应用密钥")
  await app.press("搜索")
  expect(app.requests().length).toBe(0)
  await app.type("query", "Example")
  await app.press("搜索")
  await app.waitFor("重试")
  expect(app.requests().length).toBe(2)
  expect(app.requests()[0].url).toContain("api_key=temporary-test")
  await app.press("已设置密钥")
  await app.press("移除密钥")
  await app.press("重试")
  await app.waitFor("重试")
  expect(app.requests().length).toBe(4)
  expect(app.requests()[2].url.includes("api_key")).toBe(false)
})
