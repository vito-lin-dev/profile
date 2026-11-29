# vito-lin-dev.github.io/profile

Personal site for Vito Lin. Hand-written HTML and CSS, no JavaScript on the page
and no npm packages anywhere. Posts are Markdown; a build script that
uses only Node's standard library turns them into static HTML.

```
posts/*.md            ← you write here
data/profile.json     ← identity, short bio, links
data/github.json      ← generated: repos, pull requests, diff sizes (CI refreshes every 6 hours)
data/avatars/         ← generated: project logos (GitHub org avatars)
data/projects.json    ← your one-line descriptions of the projects you contribute to
templates/base.html   page shell
assets/style.css      the whole design
scripts/build.mjs     Markdown → HTML, plus RSS and sitemap
scripts/fetch-github.mjs      GitHub API → data/github.json
scripts/lib/contributions.mjs merged / in-review rules for the open-source section
scripts/lib/icons.mjs         inline SVG icons
scripts/new-post.mjs          start a post: slug, date, front matter
scripts/linkedin-meta.mjs     LinkedIn URL → normalized `linkedin:` (and date)
scripts/og-images.mjs         per-post social cards via headless Chrome
scripts/import-linkedin.mjs   Shares.csv → posts/*.md drafts
scripts/check-site.mjs        pre-deploy checks (URLs, JSON-LD, verification file)
scripts/serve.mjs             local preview at /profile/
docs/publishing.md    step-by-step: from new post to LinkedIn
_site/                ← generated, gitignored, deployed by CI
_linkedin/            ← generated LinkedIn drafts, gitignored, never deployed
```

## Daily use

```bash
node scripts/build.mjs            # build published posts into _site/
node scripts/build.mjs --drafts   # include draft: true, for previewing
node scripts/check-site.mjs       # the same checks CI runs before deploying
node scripts/serve.mjs            # preview at http://localhost:8000/profile/
```

Push to `main` and the workflow refreshes the GitHub data, rebuilds, checks and
deploys `_site/` as a Pages artifact. Build output is never committed.

## Writing a post

The full checklist is in [docs/publishing.md](docs/publishing.md). In short:

```bash
node scripts/new-post.mjs "Why a cold vLLM boot gets 256 MiB less KV cache"
# write posts/YYYY-MM-<slug>.md, remove draft: true, push
node scripts/linkedin-meta.mjs "<linkedin url>" posts/YYYY-MM-<slug>.md   # after posting on LinkedIn
```

Front matter: `title` and `date` are required. `summary` is what people read in the
list, the RSS feed, Google results and the social card text — write it for a stranger.
Optional: `linkedin`, `series` + `series_part`, `featured: true`, `updated`, `area`,
`kind: note` (filed under Notes instead of Investigations), `prs` (PR URLs shown at the
top of the post with live status), `draft: true`.

Markdown subset: `##`/`###` headings, paragraphs, **bold**, *italic*, `code`, links,
bullet and numbered lists (not nested), blockquotes, images, fenced code, GFM pipe
tables. HTML comments are stripped from the output.

Pull requests need no editing at all: CI fetches them every day. To describe a project
or feature it on the homepage, edit `data/projects.json`.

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
4. Run `node scripts/linkedin-meta.mjs "<linkedin url>" posts/<file>.md` and push.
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

One dark theme, tuned for long reading: off-white text on a blue-grey background,
18px body text with generous line height, and each part of a page in its own softly
bordered panel. Merged / open / added / removed use GitHub's purple, green and red,
because engineers already read those colours that way. System fonts only, no
JavaScript. Colours are the token block at the top of `assets/style.css`; every
text colour passes WCAG AA on every surface it sits on.

The stylesheet URL carries a hash of its contents (`style.css?v=…`), so a deploy
never pairs new HTML with a browser's cached old stylesheet.

Icons are inline SVG from `scripts/lib/icons.mjs` (Octicons, Simple Icons, Font
Awesome; licences listed there). Project logos are the organisations' GitHub
avatars, downloaded by `fetch-github.mjs` into `data/avatars/`.

Pages: the homepage is an introduction plus two short panels (open source, selected
writing). Details live one click away: `/oss/` lists every project, and each project
has its own page (`/oss/<owner>-<repo>/`) with every pull request, its size and its
status. `assets/og-image.png` is the social card for non-post pages; each post gets
its own from `scripts/og-images.mjs`.
