# 發文流程

新增一篇文章只需要一個 Markdown 檔，不用改程式碼。整個流程是四個指令：

```bash
node scripts/post.mjs new "How the Endpoint Picker scores a pod"   # 1. 建立
node scripts/post.mjs preview                                      # 2. 邊寫邊看
node scripts/post.mjs publish                                      # 3. 上線
node scripts/post.mjs linkedin "<LinkedIn 貼文網址>"                # 4. 回填 LinkedIn 連結
```

順序是網站先上線，LinkedIn 後發。LinkedIn 第一次抓到網址時就會快取預覽圖和標題，網站還沒上線就分享，預覽會是空的或錯的。

## 1. 建立文章

```bash
node scripts/post.mjs new "How the Endpoint Picker scores a pod"
node scripts/post.mjs new "How the Endpoint Picker scores a pod" --series "Inside the llm-d Endpoint Picker"
```

會產生 `posts/YYYY-MM-<slug>.md`，帶 `draft: true`，並用 VS Code 打開（有安裝 `code` 指令的話）。

網址是 `/articles/<slug>/`。`slug` 會從標題取關鍵字自動產生（拿掉 why、how、the 這類沒人會搜尋的字），寫在 front matter 裡。發佈前可以直接改 `slug:`，不用改檔名；**發佈後不要改**，改了就是一個新網址，舊網址會從 Google 消失（CI 的 check-site 會擋下來）。

| 選項 | 作用 |
|---|---|
| `--series "名稱"` | 加入系列並自動編號，文章頁會有系列目錄和上一篇、下一篇 |

範本裡的 HTML 註解是寫作提示，建置時會自動移除，可以留著。

Articles 頁先列出全部長文，下面是短筆記（`kind: note`）；筆記和每個主題頁都依日期由新到舊排列，一頁十篇，超過的在 `/articles/page/2/`、`/articles/page/3/`，不需要任何設定。`slug` 不能叫 `page` 或 `tags`，這兩個網址已經被分頁和主題頁用掉，建置時會擋下來。

## 2. 寫作與預覽

```bash
node scripts/post.mjs preview
```

建置（包含草稿）、啟動本機伺服器、用瀏覽器打開你最近存檔的那篇草稿。之後每次存檔都會自動重建，在瀏覽器按重新整理就看得到。Ctrl+C 結束。8000 port 被佔用時會自動換下一個。

### 圖片

把圖放進 `assets/`，在文章裡這樣寫：

```markdown
![vLLM 啟動時的記憶體分配](../assets/vllm-memory-budget.png)
```

`../assets/` 這個寫法在 VS Code 的 Markdown 預覽也看得到圖。PNG、JPEG 直接放就好，publish 時會自動轉成 WebP 並改掉文章裡的路徑，原檔不會被刪，確認沒問題後可以自己刪。寬高會在建置時自動加上，圖片載入時版面不會跳動。單張超過 300 KB 會出現警告，通常裁掉多餘的部分就夠了。

### 標題層級和參考資料

文章標題就是整頁唯一的 h1，內文的段落從 `##` 開始，往下一層用 `###`，不要跳級（`##` 直接接 `####`），check-site 會擋。

文章最後放一個 `## References`，列出你參考的官方文件、論文、原始碼，一行一個：

```markdown
## References

- [Optimization and Tuning](https://docs.vllm.ai/en/v0.32.0/configuration/optimization/) — vLLM v0.32.0 documentation
- [Efficient Memory Management for Large Language Model Serving with PagedAttention](https://arxiv.org/abs/2309.06180) — Kwon et al., SOSP '23
```

這些連結會同時寫進頁面的結構化資料（`citation`），讓搜尋引擎知道這篇文章的依據；讀者也能自己查證。優先放官方文件和論文，連到特定版本的文件（像上面的 v0.32.0）比連到 latest 穩定。

### 縮圖

文章列表右邊和文末「Related articles」的縮圖，依序取用：

1. `assets/thumbs/<slug>.svg`：為這篇文章畫的示意圖，320×180。既有 17 篇都有一張，畫的是文章裡的真實數據（記憶體預算、SM 格子、編譯流程等）。
2. 沒有示意圖時，用文章裡的第一張圖。
3. 都沒有時，用第一個 tag 做成的主題卡。

新文章想要示意圖，就畫一張 320×180 的 SVG，存成 `assets/thumbs/<slug>.svg`（檔名跟 slug 一樣），publish 會一起 commit。樣式可以參考現有的那些：深色底 `#0d1117`、左上角一行灰色等寬字標題、一個圖、一個大數字。縮圖在列表上只有 160 px 寬（手機上約 90 px），字要大，元素要少。

### 程式碼區塊

在 ``` 後面寫語言，建置時會上色：`python`、`c` / `cpp` / `cuda`、`go`、`rust`、`bash` / `sh` / `console`、`yaml`、`json`、`diff`。其他語言照樣顯示，只是不上色。

### front matter

| 欄位 | 說明 |
|---|---|
| `title` | 寫結論，不寫主題。搜尋的人帶著症狀來，不是好奇心 |
| `summary` | 一到兩句，寫給不認識你的人。同時是列表摘要、RSS、Google 搜尋摘要和 LinkedIn 草稿 |
| `slug:` | 網址 `/articles/<slug>/`，自動產生，發佈前可改 |
| `tags:` | 2 到 4 個主題，逗號分隔，例如 `vllm, kv-cache, gpu-memory`。決定文章出現在哪些主題頁、文末推薦哪兩篇「Related articles」。現有的主題和說明在 `data/tags.json`；要開新主題就在那裡加一筆名稱和一句說明 |
| `featured: true` | 放在首頁「Articles」區。建議維持三篇：加新的一篇時，把最舊那篇的這一行拿掉 |
| `prs:` | 文章討論到的 PR 網址，逗號分隔。文章開頭會顯示狀態和行數，並自動更新；別人的 PR 會標出作者 |
| `updated:` | 有實質修改時的日期 YYYY-MM-DD |
| `kind: note` | 短筆記（一個重點、一兩分鐘讀完）。Articles 頁會把它列在長文下面的「Notes」；導覽列和首頁的數字只算長文。長文不用寫這一行 |
| `seo_title:` | 只用在 `<title>` 的短標題。標題加上「 — Vito Lin」超過約 60 字元時才需要 |
| `seo_description:` | 只用在 meta description 的短摘要，155 字元內。`summary` 超過這個長度時才需要 |

閱讀時間 4 分鐘以上才顯示。沒寫語言的 ``` 區塊（或 `text`、`log`）會自動換行，適合貼 log；程式碼維持橫向捲動。

先發網站、再發 LinkedIn：作品的原始出處應該是這個網站，LinkedIn 貼文連回來。

`date` 和 `draft` 不用自己改，publish 會處理。

## 3. 上線

```bash
node scripts/post.mjs publish
```

不帶檔名時，會問你是不是要發佈最近存檔的那篇草稿；也可以直接指定 `node scripts/post.mjs publish posts/<檔名>.md`。它依序做這些事，任何一步失敗就停下來，文章會恢復成草稿：

1. 檢查文章是否寫完：`slug` 格式正確且沒有和其他文章重複，`tags` 不能空白，`title`、`summary` 不能空白，範本的示範文字不能還留著，引用的圖片要存在，`prs:` 的每個網址格式正確而且 PR 真的存在（CI 不會擋錯誤的 `prs:`，只會在文章裡顯示一個壞掉的連結，所以在這裡檢查）。
2. PNG、JPEG 轉成 WebP，文章裡的路徑一起改掉。
3. 刪掉 `draft: true`，`date` 改成今天（台北時間）。
4. 跑 CI 會跑的所有檢查：單元測試、建置、社群預覽圖、`check-site --live`（和線上目前的 sitemap 比對，跟 CI 一樣）。
5. 只 commit 這篇文章和它用到的圖片，工作目錄裡其他還沒 commit 的修改不會被帶進去。
6. 問你要不要 push（push 到 `main` 就是部署）。按 Enter 就是要。不在 `main` 分支時不會 push，只會提醒你。
7. push 之後每 15 秒檢查一次文章網址，上線了會告訴你（通常 1 到 3 分鐘）。部署進度也可以在 GitHub 的 Actions 頁面看。
8. 印出 LinkedIn 草稿，並複製到剪貼簿。

## 4. 發 LinkedIn，回填連結

網站上線後，以剪貼簿裡的草稿為起點，改寫成能獨立閱讀的貼文再發出。草稿檔在 `_linkedin/<slug>.txt`，每篇還沒有 `linkedin:` 欄位的已發佈文章都會有一份。

發出後在 LinkedIn 貼文上按「複製連結」，然後：

```bash
node scripts/post.mjs linkedin "<複製的網址>"
```

它會把連結寫進最新一篇還沒有 LinkedIn 連結的文章（要指定別篇就在最後加檔名），commit，然後問你要不要 push。任何形式的 LinkedIn 網址都可以，會統一存成 `https://www.linkedin.com/feed/update/urn:li:<activity|share>:<id>/`。上線後文章頁會出現「Discussion on LinkedIn」。

如果 LinkedIn 顯示的預覽圖不對，用 LinkedIn Post Inspector 貼文章網址，強制它重新抓取。

先發 LinkedIn、後補文章的情況（例如舊文章），用 `node scripts/linkedin-meta.mjs "<網址>" posts/<檔名>.md --date`，會把文章日期設成 LinkedIn 的發文日期。

## 改已發佈的文章

直接改 Markdown，用 `preview` 確認，然後一般的 `git commit` 和 `git push`。有實質修改就加上 `updated: YYYY-MM-DD`。不要改檔名。

## 不需要手動處理的事

- **新的 PR、PR 被合併**：CI 每 6 小時和每次 push 都會從 GitHub 抓。merged / open 的數量、每個 PR 改了幾個檔案和幾行、/oss/ 與各專案頁面的清單都會自動更新。用 merge script 合併再關閉的 PR（例如 Apache Spark）也會自動算成 merged。
- **Review 別人的 PR**：你送出過 review（Approve、Comment 或 Request changes）的 PR 會算進「Reviews given」，一個 PR 不管 review 幾次都只算 1；只在對話串留言不算。首頁和 /oss/ 顯示總數，專案卡片和專案頁顯示該專案的數量與清單。數字和 GitHub 搜尋 `is:pr reviewed-by:vito-lin-dev -author:vito-lin-dev` 的結果一致。只 review 過、沒有自己 PR 的專案只計入總數，不會有專案頁。
- **第一次貢獻新的專案**：只要有 merged 或 open 的 PR，就會自動出現在 /oss/ 的清單，並產生自己的專案頁 `/oss/<owner>-<repo>/`，logo 也會自動下載。
- **sitemap、RSS（全文）、社群預覽圖、圖片寬高**：建置時產生。

專案的排序是自動的：PR 總數（merged 加 open）多的在前，同數時最近有活動的在前。/oss/ 依這個順序列出全部；首頁只顯示總數，以及至少有一個 merged PR 的組織 logo。還沒有 merged PR 的專案仍有專案頁，但會加上 `noindex` 並且不進 sitemap。`data/projects.json` 裡的順序不影響排序。

只有一種情況需要改 `data/projects.json`：第一次貢獻新專案時，補一句專案是什麼（`what`）和「我在這個專案做了什麼」（`mine`）。沒寫 `what` 會用 GitHub 的 repo 描述（去掉 emoji、截到約 80 字元）；沒寫 `mine` 專案頁就沒有說明。`mine` 不要寫是否已合併，旁邊的數字會顯示。

## 出問題時

| 狀況 | 處理 |
|---|---|
| publish 說 `Not ready yet` | 照列出的項目改，再跑一次 publish |
| 某個檢查失敗 | 文章已恢復成草稿，看上面的錯誤訊息修正後再跑一次 |
| 圖片沒轉成 WebP | 找不到 Chrome 或 Edge 時會保留原檔，網站照樣正常；可以用 `CHROME_PATH` 指定瀏覽器路徑 |
| push 失敗 | commit 還在，處理好（例如先 `git pull --rebase`）之後 `git push` |
| 等很久還沒上線 | 見下一節 |
| 想撤下已發的文章 | 不要刪檔或加回 `draft: true`：網址一旦上線，check-site 會比對線上的 sitemap，網址消失就擋下部署（這是為了不讓 Google 和別人的連結斷掉）。保留檔案，把內文改成一段說明（例如內容有誤、已被哪篇取代並附連結）就好 |

## push 之後 CI 失敗

部署分兩個 job：`build`（測試、抓 GitHub 資料、建置、check-site、打包）和 `deploy`（換上新版）。`deploy` 只在 `build` 全部成功後才會執行，所以 `build` 裡任何一步失敗，**線上網站維持上一版，完全不受影響**，只是新文章還沒出現。commit 已經在 `main` 上，每 6 小時的排程也會用同一份 commit 再跑一次，修好之前每次都會失敗。

本機 publish 已經跑過同樣的檢查，CI 還會失敗，通常是兩台機器看到的東西不同：

- CI 會重新抓 GitHub 資料，你本機的 `data/github.json` 可能比較舊，新資料讓建置或檢查出了問題。
- 那段時間 GitHub 或網路出問題（重跑就好）。

處理順序：

1. 打開 `https://github.com/vito-lin-dev/profile/actions`，點失敗的那次，看是哪一步、錯誤訊息是什麼。
2. 看起來是暫時性的（網路逾時、GitHub API 5xx）：按右上角「Re-run all jobs」。
3. 是內容的問題：在本機修好，`node scripts/build.mjs` 加 `node scripts/check-site.mjs --live` 確認通過，然後 commit、push。
4. 一時修不好又想讓 CI 恢復綠燈：`git revert HEAD` 再 push，把這篇撤回成發佈前的狀態。因為它從來沒上線過，撤回不會讓任何網址消失，check-site 不會擋。
