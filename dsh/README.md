# 研迹 · Traca

在 DSH 左侧导航点击「研迹」。从「人物与机构」「论文」或「研究方向」开始，输入姓名、机构、论文标题、DOI、研究方向或 OpenAlex 编号。可尝试在「研究方向」中输入「单细胞」。

- 在候选列表核对机构与作者编号。中文姓名按拼音生成英文署名候选，同名或多音字需要人工核对。常用学校、公司和主题采用中英文对照表。
- 在「学术轨迹」里选择年份、研究方向或彩色圆点，再浏览下方的论文。支持按年、每两年及每五年汇总。
- 在「关系网络」里点击人物、学校或公司，再从下方论文列表查看关联证据。可选择「继续探索」把这个节点设为中心。
- 在图下方切换高引和最新样本。打开论文可复制引用、访问 DOI 或从署名进入作者页。

每次查询会把检索词或公开编号发送给 OpenAlex，需要网络。遇到限流可稍后重试，也可在「API 密钥」输入可选的 OpenAlex 个人密钥，仅在当前页面内使用。无需模型、MCP 或单独启动其他应用。插件不读取会话。

每次分析最多 100 篇作品。方向按标题关键词和 OpenAlex 主主题归类。机构包含合著者的署名单位，无法据此确认任职关系。大型合作的署名记录可能不完整。

## Traca

Open Traca from the DSH left sidebar. Search a name, institution, paper, DOI, topic or OpenAlex ID. Pick a year, direction, bubble or network node to filter the underlying papers. Follow a DOI or select an author to explore further.

Live queries go to OpenAlex. The optional OpenAlex key is held in the current panel only. Each chart represents up to 100 highly cited or recent works. Direction labels use title keywords and primary topics. Coauthors’ affiliations do not establish employment. No language model or MCP service is required.
