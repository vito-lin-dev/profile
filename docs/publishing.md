# 發文流程

網站先上線，LinkedIn 後發。LinkedIn 在第一次抓到網址時就會快取預覽圖和標題，網站還沒上線就分享，預覽會是空的或錯的。

## 1. 建立文章

```bash
node scripts/new-post.mjs "How the Endpoint Picker scores a pod"
node scripts/new-post.mjs "How the Endpoint Picker scores a pod" --series "Inside the llm-d Endpoint Picker"
```

會產生 `posts/YYYY-MM-<slug>.md`，日期是今天（台北時間），並帶 `draft: true`。檔名就是網址 `/writing/YYYY-MM-<slug>/`，發佈後不要改檔名，改了就是一個新網址，舊網址會從 Google 消失（CI 的 check-site 會擋下來）。

加 `--series` 時會自動編號，接在同系列既有文章之後。系列文章頁會出現系列目錄，文末有上一篇、下一篇。

## 2. 寫作與預覽

```bash
node scripts/build.mjs --drafts && node scripts/serve.mjs
```

打開 http://localhost:8000/profile/ 。範本裡的 HTML 註解是寫作提示，建置時會自動移除，不會出現在網頁原始碼。

## 3. 發佈前

- 填 `summary`：一到兩句，寫給不認識你的人。它同時是列表摘要、RSS、Google 搜尋摘要和 LinkedIn 草稿的內容。
- 刪掉 `draft: true`。
- 想放在首頁「Selected writing」就加 `featured: true`。
- 論文筆記或學習筆記加 `kind: note`（或建立時用 `--note`），會放在 Writing 頁的「Notes」區；不加就是「Investigations」，給原創的追查文章。
- 文章有討論到 PR（自己的或別人的），加 `prs:` 列出網址，逗號分隔。文章開頭會顯示這些 PR 的狀態和行數，並且自動更新；別人的 PR 會標出作者。
- 檢查：

```bash
node scripts/build.mjs && node scripts/check-site.mjs
```

## 4. 推上線

commit 後 push 到 `main`。CI 會抓最新的 GitHub 資料、建置、產生這篇的社群預覽圖、跑檢查，然後部署。到 Actions 頁面確認成功，再打開文章網址確認。

## 5. 發 LinkedIn

本機建置後，每一篇已發佈、還沒有 `linkedin:` 欄位的文章，都會在 `_linkedin/<slug>.txt` 產生一份草稿（標題、摘要、系列、文章連結）。以它為起點改寫成能獨立閱讀的貼文，再發到 LinkedIn。

如果 LinkedIn 顯示的預覽圖不對，用 LinkedIn Post Inspector 貼文章網址，強制它重新抓取。

## 6. 回填 LinkedIn 連結

在 LinkedIn 貼文上按「複製連結」，然後：

```bash
node scripts/linkedin-meta.mjs "<複製的網址>" posts/YYYY-MM-<slug>.md
```

任何形式的 LinkedIn 網址都可以，會統一存成 `https://www.linkedin.com/feed/update/urn:li:<activity|share>:<id>/`。commit 並 push 後，文章頁會出現「Discussion on LinkedIn」，那篇的 LinkedIn 草稿也不會再產生。

先發 LinkedIn、後補文章的情況（例如舊文章），加上 `--date`，會把文章日期設成 LinkedIn 的發文日期。

## 不需要手動處理的事

- **新的 PR、PR 被合併**：CI 每 6 小時和每次 push 都會從 GitHub 抓。merged / in review 的數量、每個 PR 改了幾個檔案和幾行、/oss/ 與各專案頁面的清單都會自動更新。用 merge script 合併再關閉的 PR（例如 Apache Spark）也會自動算成 merged。
- **第一次貢獻新的專案**：只要有 merged 或 open 的 PR，就會自動出現在首頁的「Also」和 /oss/ 的「Other contributions」，並產生自己的專案頁 `/oss/<owner>-<repo>/`，logo 也會自動下載。
- **sitemap、RSS、社群預覽圖**：建置時產生。

只有兩種情況需要改 `data/projects.json`：想把某個專案放進首頁的主表格（`status: "active"`），或想寫一句「我在這個專案負責什麼」。
