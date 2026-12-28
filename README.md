# vito-lin-dev.github.io/profile

Personal site for Vito Lin. Hand-written HTML and CSS, no npm packages anywhere,
and the only JavaScript is a few lines for the light/dark theme button and for marking
the section being read in an article's contents. Posts are Markdown; a build script that
uses only Node's standard library turns them into static HTML.

```
posts/*.md            ← you write here
data/profile.json     ← identity, short bio, About page (introduction and stack)
data/projects.json    ← your one-line descriptions of the projects you contribute to
data/github.json      ← generated: repos, pull requests, diff sizes (CI refreshes every 6 hours)
data/avatars/         ← generated: project logos (GitHub org avatars)
templates/base.html   page shell
assets/style.css      the whole design
docs/publishing.md    step-by-step: from new post to LinkedIn

scripts/build.mjs             entry point: reads posts, writes every file into _site/
scripts/render/               one module per page type
  context.mjs                 shared data: profile, GitHub data, projects, base URL
  layout.mjs                  page shell, canonical URL, Open Graph, JSON-LD
  components.mjs              project cards, diff sizes, totals, post lists
  home.mjs  articles.mjs (index, tag pages, article pages)  oss.mjs  about.mjs
  misc.mjs                    404, RSS, sitemap
  social.mjs                  social-card and thumbnail HTML, LinkedIn drafts
scripts/lib/                  pure helpers, covered by scripts/test/
  markdown.mjs  highlight.mjs  front-matter.mjs  linkedin.mjs  contributions.mjs
  posts.mjs  image-size.mjs  feed-html.mjs  icons.mjs  chrome.mjs  to-webp.mjs
  slug.mjs  related.mjs  legacy.mjs (old /writing/ addresses → redirects)
  paginate.mjs (list pages and the page-number window)
data/tags.json        ← tag names and one-line descriptions (tag pages, thumbnails)
assets/thumbs/        ← one 320×180 SVG drawing per article, named <slug>.svg (list thumbnails)
scripts/post.mjs              writing and publishing: new, preview, publish, linkedin
scripts/fetch-github.mjs      GitHub API → data/github.json
scripts/og-images.mjs         per-post social cards and list thumbnails via headless Chrome / Edge
scripts/check-site.mjs        pre-deploy checks (URLs, JSON-LD, links, verification file)
scripts/new-post.mjs          start a post: slug, date, front matter (post.mjs new calls it)
scripts/linkedin-meta.mjs     LinkedIn URL → normalized `linkedin:` (and date)
scripts/import-linkedin.mjs   Shares.csv → posts/*.md drafts
scripts/serve.mjs             local preview at /profile/

_site/  _linkedin/  .cache/   ← generated, gitignored
```

## Daily use

```bash
node scripts/build.mjs            # build published posts into _site/
node scripts/build.mjs --drafts   # include draft: true, for previewing
node scripts/check-site.mjs       # the same checks CI runs before deploying
node --test "scripts/test/*.test.mjs"   # unit tests (CI runs them first)
node scripts/serve.mjs            # preview at http://localhost:8000/profile/
```

Push to `main` and the workflow refreshes the GitHub data, rebuilds, checks and
deploys `_site/` as a Pages artifact. Build output is never committed.

## Writing a post

A post is one Markdown file; no code changes. The full guide is in
[docs/publishing.md](docs/publishing.md). In short:

```bash
node scripts/post.mjs new "Why a cold vLLM boot gets 256 MiB less KV cache"
node scripts/post.mjs preview      # live preview, rebuilt on every save
node scripts/post.mjs publish      # checks, WebP, commit, push, wait until live, LinkedIn draft
node scripts/post.mjs linkedin "<linkedin url>"   # after posting on LinkedIn
```

Images go in `assets/` and are written `![alt](../assets/name.png)`; `publish`
converts PNG and JPEG to WebP (with the local Chrome or Edge) and updates the post.

Front matter: `title` and `date` are required. `summary` is what people read in the
list, the RSS feed, Google results and the social card text — write it for a stranger.
`slug` is the address, `/articles/<slug>/`: keywords, set by `post.mjs new` from the
title, never changed after publishing. `tags` (2 to 4, comma-separated, names in
`data/tags.json`) put the post on its topic pages and choose its two "Related
articles". Optional: `linkedin`, `series` + `series_part`, `featured: true` (listed
under "Articles" on the homepage), `updated`, `prs` (PR URLs shown after the post's
introduction with live status), `draft: true`, and:

- `kind: note` for a short post (one idea, a minute or two). `/articles/` lists the
  articles first and the notes under them, and the count in the Articles tab and on
  the homepage is articles only. Leave it out for an article.
- `seo_title` and `seo_description`: shorter versions for the `<title>` and the meta
  description only, when the title (plus " — Vito Lin") runs past about 60 characters
  or the summary past about 155. The page, the lists and the feed keep `title` and
  `summary`.

Reading time is shown from four minutes up. A fenced block with no language (or
`text` / `log`) wraps its long lines; code scrolls instead.

**Lists are paged.** `/articles/` (its notes) and every tag page show ten posts, newest first
(`PAGE_SIZE` in `scripts/render/articles.mjs`); the rest are at `…/page/2/`,
`…/page/3/`. Each page has its own canonical address and title; only the first is in
the sitemap, the articles themselves are all there. `page` and `tags` cannot be used
as a `slug`, because those addresses are taken; the build stops if one is.

**About** comes from `data/profile.json`, under `about`: `intro`, one paragraph
(Markdown links work; a link inside the site carries the base path, as in
`[text](/profile/oss/)`); `work`, three pieces to start with (`title`, `link`, `note`);
`ask`, the subjects I can talk about; `contact`, one paragraph; and `stack`, a list of
`{ name, logo, link }` shown as a row of pills with the logo on the right. `logo` is a
file in `assets/stack/`; `link` (like the ones in `work`) is a path inside the site
without the base path, e.g. `articles/tags/cuda/`.

A post ends with `## References`: the docs, papers and code it builds on. Those
links also go into the page's `BlogPosting` JSON-LD as `citation`. Each article page
also carries a `BreadcrumbList`, and `check-site` fails a page with more or fewer
than one `<h1>` or a post whose headings skip a level.

**Addresses.** Articles live at `/articles/<slug>/`. Until November 2026 they lived
at `/writing/<file name>/`; every one of those addresses (listed in
`scripts/published-urls.txt`) is now a redirect page — immediate meta refresh plus a
canonical link, which Google treats as a permanent redirect — so links on LinkedIn
and in search results keep working. The RSS feed keeps the old address as those
posts' `<guid>`, so feed readers do not show them as new.

Markdown subset: `##`/`###` headings, paragraphs, **bold**, *italic*, `code`, links,
bullet and numbered lists (not nested), blockquotes, images, fenced code, GFM pipe
tables. HTML comments are stripped from the output. Fenced code is highlighted at
build time for `python`, `c` / `cpp` / `cuda`, `go`, `rust`, `bash` / `sh` /
`console`, `yaml`, `json` and `diff`; other languages stay plain. The RSS feed
carries each post's full text.

Pull requests need no editing at all: CI fetches them every 6 hours. Projects are
ordered by number of pull requests (merged plus open), then by most recent
activity; `/oss/` lists all of them in that order. "Reviews given" counts other people's pull
requests I submitted a review on (GitHub's `reviewed-by:` search, one per pull
request); it is shown but plays no part in the order, and a repository with reviews
only gets no project page. The homepage shows only the
totals (merged, open, reviewed, lines merged), the date the data was last fetched and,
under them, the logos and names of the organisations that have merged at least one
pull request, as one link to `/oss/`. "Open" means open and not a draft: GitHub cannot
say whether a reviewer has looked. A project with nothing merged yet still gets its
page, but the page is `noindex` and stays out of the sitemap.
`data/projects.json` only holds the descriptions (`what`, `mine`); its order
changes nothing. Give every project both: without `what`, the GitHub description is
used, minus emoji and cut to about 80 characters.

## Moving your existing LinkedIn posts across

First work out which kind you have. Open one of your posts and look at its URL:
`/posts/...` is a short feed post, `/pulse/...` is a long-form Article. They land in
different files in the export.

1. On desktop LinkedIn: **Settings & Privacy -> Data privacy -> Get a copy of your data**.
   - Short posts only: choose *Want something in particular?* -> **Posts**. Ready in
     roughly ten minutes.
   - If you have Articles too: request the **larger archive**. It takes up to 24 hours
     and arrives in two emails.
2. Download and unzip. `Shares.csv` holds every short post with its date, URL and full
   text. `Articles/` holds one HTML file per long-form article.
3. Convert whichever you have:

```bash
node scripts/import-linkedin.mjs ~/Downloads/Shares.csv    # short posts
node scripts/import-linkedin.mjs ~/Downloads/Articles      # long articles
```

Each becomes a `posts/*.md` file with `draft: true`, its date, its LinkedIn URL, and a
provisional title. Reshares and one-liners are skipped. Article imports keep code
blocks, lists, links and blockquotes; they also drag in a stray "Published on ..."
line and sometimes a wrong date, so check the top of each file.

4. Then edit. This is the part that matters, and no script can do it:

   - Give it a title that states the finding, not the topic. "Why cuTile's tutorial
     imports fail" beats "Some notes on cuTile".
   - Write the `summary`. One or two sentences, aimed at a stranger deciding whether
     to read.
   - Paste in the things a feed post could not hold: the actual error output, the
     actual diff, the version numbers, a link to the PR.
   - Cut the feed scaffolding — the hook line that only made sense mid-scroll, the
     "thoughts?" sign-off, the hashtags.
   - Remove `draft: true`.

The download link expires after 72 hours, so keep a copy of the CSV somewhere safe.

Do not publish all ten at once. Go oldest-first over two or three weeks, so the site
reads as alive rather than dumped.

## Cross-posting from here on

Your site is the canonical version. LinkedIn gets a shorter, self-contained version —
not a copy, and not a teaser.

1. Write the full piece in `posts/`, push, confirm it is live.
2. Start from the draft the build wrote to `_linkedin/<slug>.txt`, and write a LinkedIn post that delivers the insight on its own, so that someone who
   never clicks still got something. Around 150–250 words. First two lines carry it:
   the feed truncates the rest behind *see more*.
3. Do not paste the URL in the post body. Say "full writeup on my site" instead, and
   keep the actual link in your **profile's Featured section, website field and About
   section** — those are not feed content, so no reach cost.
4. Run `node scripts/post.mjs linkedin "<linkedin url>"` (it commits and offers to push).
   The article header then links back as *Discussion on LinkedIn*, closing the loop.

**On the reach penalty, the evidence conflicts and you should know that.** Several 2026
analyses claim outbound links in the body cut reach by roughly 60% and that the old
"link in the first comment" workaround is now caught as well. A larger study of 1.3
million posts puts the drop at about 19% for a single body link and also finds the
first-comment trick no longer helps. Nobody outside LinkedIn can measure this cleanly,
and the numbers move. What every source agrees on is the part that is actually within
your control: the post has to be worth reading without the click. Build that habit and
the algorithm question mostly stops mattering.

Two structural things that beat any posting tactic:

- **One narrow topic.** Rust, CUDA, and the toolchain between them. Consistency on a
  single subject is what makes you findable and quotable; range makes you invisible.
- **Write the post the moment you fix something.** Your PR descriptions to
  `NVlabs/cuda-oxide` are already the first draft of ten articles. That is a supply of
  material almost nobody else has.

## Design notes

One dark theme, modelled on GitHub's (Primer) so it reads like the place its
readers already spend their day: the same background, borders, link blue, and
purple / green / red for merged, open, added and removed. Sections are GitHub
"Box"es (bordered, with a tinted header strip), the navigation uses repository-style
tabs with counters and an orange underline, and post bodies follow GitHub's
Markdown styling (rule under h2, tinted code, zebra tables). Type stays larger than
GitHub's (18px body, generous line height) because the pages are for reading.
System fonts only. Colours are the token block at the top of `assets/style.css`:
dark tokens, and a `:root[data-theme="light"]` block with GitHub's light colours.
The site follows the system's light/dark setting (`prefers-color-scheme`), live.
The sun/moon button in the header overrides it and remembers the choice in
`localStorage`; picking the theme the system already uses clears the saved choice,
so the site follows the system again. The script is inline in `templates/base.html` (one part in
`<head>` so the right theme applies before the first paint, one part at the
end of `<body>` for the button; the first also sets the `color-scheme` meta, so a
light page never flashes dark). Without JavaScript the button stays hidden and
the site is dark. Every text colour passes WCAG AA in both themes, and an axe scan
of every page is clean in both.

Small screens are handled in one section at the end of `assets/style.css`, in three
steps (40rem, 30rem, 22.5rem). A phone shows names and titles, not descriptions:
the figures and the project cards sit two to a row (logo, repository name, counts),
an article is its title and date over its drawing at full width, and the page
numbers become "Page 2 of 3". Below 48rem the header is two rows (brand and icons,
then the tabs), and the current tab's underline sits on the header's bottom edge. Tables keep
numbers on one line and their row labels in view while they scroll, and links are at
least 32px tall.

The stylesheet URL carries a hash of its contents (`style.css?v=…`), so a deploy
never pairs new HTML with a browser's cached old stylesheet.

Icons are inline SVG from `scripts/lib/icons.mjs` (Octicons, Simple Icons, Font
Awesome; licences listed there). Project logos are the organisations' GitHub
avatars, downloaded by `fetch-github.mjs` into `data/avatars/`.

The stack logos on the About page are in `assets/stack/`: `llm-d.png` is a copy of
the llm-d GitHub avatar; the SVGs are Simple Icons paths (CC0 1.0) in each brand's
colour, except `rust.svg`, the Rust logo, which Simple Icons ships under CC BY-SA
4.0 (rust-lang.org/policies/media-guide). Logos are trademarks of their owners and
are used only to name the technology.

Topics: the articles index and tag pages show six topics, and the rest behind
"11 more topics" (a `<details>`, so it needs no JavaScript). The first ones are those
listed in `topics` in `data/profile.json`, in that order: what the site is about, not
what has the most posts. After them come the others, most-used first. The number
shown is `TOPICS_SHOWN` in `scripts/render/articles.mjs`.

Pages: the homepage is an introduction plus two short panels (open source: the
three totals and the organisations; articles: the featured three). Details live one click
away: `/oss/` lists every project in one list, and each project
has its own page (`/oss/<owner>-<repo>/`) with every pull request, its size and its
status. `assets/og-image.png` is the social card for non-post pages; each post gets
its own from `scripts/og-images.mjs`.
