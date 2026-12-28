# 研迹 · Traca

在 DSH 左侧导航点击「研迹」。在同一个搜索框输入姓名、机构、论文标题或研究方向，例如「单细胞」。结果会标明类型。粘贴 ORCID、DOI 或 OpenAlex 编号可直接查询。

展开「高级搜索」可指定类型和作者单位。收起后条件仍然生效。点「重置条件」可保留搜索词并恢复自动识别。

左上角可后退、前进或回到首页。切换页面时保留筛选、选中项和滚动位置。焦点在插件内且未编辑输入框时，可按 Alt + ← / →，在 macOS 上也可按 ⌘ + [ 或 ⌘ + ]。

首页显示最近 4 条检索。点搜索框内的历史图标，或按 ↑ / ↓ 浏览最近 30 条检索。Enter 确认搜索，Esc 恢复输入。搜索词、类型和作者单位保存在本机，可单条删除或清空。

同名时可搜 `姓名 @ 单位`。研迹将单位名称单独发送到 ROR 机构目录，遇到多个匹配项时请核对机构。在 OpenAlex 或 Crossref 候选页输入单位，只会筛选现有记录。点「按单位查找」可按姓名和单位重新检索。作者页可展开「署名单位」核对原文。

- OpenAlex 每次展示最多 100 条作者记录，优先显示全名一致的作者。点「加载更多作者」继续查找，已有筛选条件会保留。点「只看同名作者」可隐藏相似姓名和其他类型的记录，再按单位、研究方向或 ORCID 筛选。中文姓名按拼音生成英文署名候选，同名或多音字需要人工核对。
- 「学术轨迹」将有论文记录的年份分为前后两段，列出各段主要方向和被引最多的作品。没有被引记录时显示最近发表的作品。柱高表示每 1、2 或 5 年的发文量，圆圈显示各方向的篇数。可点柱形、方向或圆圈筛选论文。
- 关系图默认显示关联论文至少 3 篇的节点。悬停「最少篇数」滑杆可查看当前值，拖到最左端可显示全部。滑杆只调整图，表格翻页和排序不改变图上位置。密集时仅在空位显示名称。悬停可查看名称、篇数和年份，点选节点后表格定位到对应行。
- 「关联明细」在图下方独占一行，点「收起关系图」可专心查表。可按名称或 ORCID 检索所选类别中的全部记录。在「全部篇数」中选一个确切篇数，或选「自定义范围」填写下限、上限或两者。范围包含两端。点 × 清除篇数条件，保留搜索词。选中低于图中篇数下限的记录时，图中会临时补上该节点。
- 点图内左下角图例中的色点或类别名，可分别显示或隐藏人物、学校和公司。点「公司」旁的「只看」即可单独查看公司，点「全部」恢复所有类别。图和表同步更新。
- 悬停节点或表格行会同步高亮，节点之间的虚线表示出现在同一篇论文中。中心显示当前对象的名称和按年份、方向筛选后的样本篇数，外围圆的大小表示关联篇数。表格可按名称、最近年份和篇数排序，图钉标出额外显示的类别代表、悬停或选中节点。
- 拖动节点调整位置，拖动背景平移，使用按钮或按住 Ctrl 或 ⌘ 滚动缩放。点「适应窗口」复位。右上角展开按钮让关系图铺满窗口，按 Esc 恢复。
- 选中节点或表格行可查看年份、主要方向与代表论文，并筛选下方轨迹和论文表。在学术轨迹上方点「查看论文」可直达对应记录，论文表支持标题、作者、方向或 DOI 筛选，点年份或被引数切换排序。
- 「继续探索」将选中节点设为中心。沿上方路径可返回先前的筛选状态。
- 在 OpenAlex 图表下方切换高引和最新样本。打开论文可复制引用、访问 DOI 或从署名进入作者页。

插件跟随 DSH 的明暗设置。检索需要联网，检索词或公开编号发送给 OpenAlex。检索和默认分类无需模型或 MCP。首次打开时的密钥提示可跳过，显示状态保存在本机。

本机缓存最近 5 个成功查询的结果，按搜索词、类型和作者单位区分。每条从查询成功起保留 24 小时，重复查看不会延长有效期。只有联网时才能使用缓存。命中时，右上角会显示「上次搜索」和取回时间。点「重新搜索」可直接联网更新当前结果。删除历史会一并删除对应缓存。

可在「学术轨迹」点「AI 归类」，选择仅处理未分类作品、复核标题聚类或细分全部作品。点「开始归类」才会将所选标题、临时序号和方向名发送给 DSH 默认模型，可能产生费用。研迹不读取聊天记录。AI 分组名称统一用英文，理由使用开始归类时的 DSH 界面语言。原始主题单独显示。展开建议核对标题和依据，勾选后应用。结果仅保留在当前样本中，点「已应用 AI 归类」可恢复原分组。

点击右上角「检索设置」打开弹窗。按 Esc、点击弹窗外部或右上角的 × 即可关闭，已应用的设置继续生效。

在弹窗中填写 [OpenAlex API Key](https://openalex.org/settings/api-key) 并点「保存」。本机 DSH 凭据服务会保留密钥，重启后自动使用。DSH 仅通过请求头将密钥发送给 OpenAlex。点「更换」后，保存新密钥前会继续使用原密钥。点「移除」会删除研迹保存的密钥并恢复匿名查询。

短时限流最多自动重试一次。持续限流、请求被拒、超时或服务故障时，默认将可用的检索词、单位、DOI 或 ORCID 发送给 Crossref。可在「检索设置」关闭自动切换，改为手动选择。此偏好保存在本机。仅有 OpenAlex 编号、正常返回空结果、主动取消或断网时不会自动切换。论文检索无结果时，可点「在 OpenReview 搜索」查找投稿。点击后才会在外部网站搜索。结果旁会标明实际来源。继续探索沿用 Crossref，自动切换后可在「检索设置」中用 OpenAlex 重试原请求。Crossref 样本按 DOI 去重，不同版本可能分别有 DOI。

按姓名检索时，研迹先查最多 100 条带 ORCID 的 Crossref 记录，只用同名作者本人的编号生成候选。随后不限编号补查最多 100 条，按 DOI 去重。候选名单仅覆盖这两批样本。姓名按输入顺序匹配。在「同名作者」中按单位、合作者或标题筛选，再选择一个 ORCID。轨迹只包含列出该编号的作品。缺少编号时，在「待核对论文」中勾选属于同一作者的论文。关系网中的合作者缺少编号时按署名统计，仍可能涉及多位作者。

每次分析最多 100 篇作品。研究方向优先使用 OpenAlex 主题或 Crossref 学科标签。缺失时，研迹根据当前样本中不同标题的共同词组在本地聚类。标题聚类随样本变化。缺少依据的作品可在「未分类」中查看，不计入方向数。机构包含合著者的署名单位，无法据此确认任职关系。大型合作的署名记录可能不完整。

## Traca

AI grouping is optional. In Trajectory, choose a scope and review the default DSH model. Start grouping sends the selected titles, temporary numbers and direction names to that model. Charges may apply. No conversations or author fields are included. Review each proposed group and apply only the ones you want. Results stay in the current view and can be undone.

Open Traca from the DSH left sidebar. Use the same search box for a name, ORCID, institution, paper, DOI, topic or OpenAlex ID. Open Advanced search to limit results to one type. Reset filters keeps the query and restores automatic detection.

Use Back, Forward and Home in the upper left. The panel remembers filters, selections and scroll position. When focus is inside the panel and outside input fields, use Alt + Left or Right, or Command + [ or ] on macOS.

Use ↑ and ↓ in the search box to browse the last 30 searches. Enter submits the query and Esc restores the draft. Queries, types and affiliations are saved locally. Remove individual entries or clear the list.

Traca caches the five most recently used successful searches on this device. The query, type and affiliation identify each search. Results expire 24 hours after retrieval. Reopening them does not extend that time. Cached results are available only while online. When the toolbar shows Last search and the retrieval time, choose Search again to fetch fresh results. Deleting a history entry also deletes its cached results.

Use `name @ institution` or enter an affiliation in Advanced search. Only the institution field is sent to ROR. Choose between possible matches when a name is ambiguous. Search by affiliation runs a new OpenAlex or Crossref query beyond the current candidates. Expand Byline affiliations on an author page to see the original names.

OpenAlex returns up to 100 author records at a time, with full name matches first. Load more authors keeps your filters in place. Choose Exact author names only to hide similar names and other types of results, then filter by affiliation, research topic or ORCID.

The timeline compares two halves of the observed publication years. Bars show publication totals for each 1, 2 or 5 year period. Choose a bar, direction or bubble, then select a collaborator to see papers matching both filters. The graph initially shows connections with at least three related papers. Move the Min. papers slider to the far left to show all connections. The table searches all records in the visible categories, regardless of the slider. In Connections below the graph, choose an exact count from Any count or select Custom range. Either bound can be left blank. Both endpoints are included. Hide graph keeps the category controls available. Selecting a row below the minimum temporarily reveals that node in the graph. Hover for names and counts or zoom in for more labels. Selecting a node reveals its table row. Choose categories from the legend. Hover over a node or table row to highlight its counterpart. Larger nodes indicate more shared papers. Dashed lines connect nodes appearing in the same record. Drag a node to reposition it or the background to pan. Use Ctrl or Command with the scroll wheel to zoom. Expand the graph and press Esc to restore it. Selecting a node or row filters the timeline and publications. Sort papers by year or citations, or filter by title, author, topic or DOI. Choose Explore to change the center and use the path above to return.

AI grouping uses English names. Explanations use the DSH interface language when you start grouping. Original source topics remain visible separately.

The panel follows DSH appearance settings. Searches require an internet connection and use OpenAlex anonymously by default. In Search settings, enter a personal [OpenAlex API key](https://openalex.org/settings/api-key) and select Save. DSH stores the key in its local credential store and uses it after restart. Only the DSH host reads the saved key and sends it to OpenAlex in the Authorization header. Select Change to replace it. Canceling or closing the dialog keeps the current key. Remove deletes Traca’s saved key and restores anonymous search.

If OpenAlex times out, rejects a request, remains rate limited or fails, Traca automatically sends the term, affiliation, DOI or ORCID to Crossref. You can disable this in Search settings. This preference is saved locally. Empty results, cancellation, offline status and OpenAlex IDs alone do not trigger a switch. If no papers are found, choose Search OpenReview to look for submissions on its website. A source label identifies the provider for each view. Following Crossref results keeps using Crossref. After an automatic switch, open Search settings to retry the original request with OpenAlex.

Traca first checks up to 100 Crossref records with ORCIDs, then checks up to 100 more without that filter. The author list covers only these samples. Names must match in the order entered. Each ORCID on a matching byline gets its own row. Filter by affiliation, coauthor or title, then pick one ORCID to see records listing it. Review and select papers without IDs separately.

Each chart shows up to 100 works. Coauthors without IDs are grouped by name and may include namesakes. Directions follow the first available OpenAlex topic or Crossref subject. Works without topics are grouped locally by terms shared across distinct titles. Unclassified records remain visible and do not count as directions. Coauthors’ affiliations do not establish employment. Browsing and automatic grouping work without a language model or MCP service.
