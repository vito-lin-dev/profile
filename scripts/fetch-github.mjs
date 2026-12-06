/**
 * Pulls public GitHub activity into data/github.json, so the site is built from
 * a file and visitors never hit the GitHub API.
 *
 *   node scripts/fetch-github.mjs
 *
 * CI runs this on every push and every 6 hours, so new pull requests and merges
 * show up on the site without anyone editing a file. GITHUB_TOKEN, when set,
 * raises the rate limit from 60 to 1,000 requests an hour.
 *
 * If GitHub is unreachable or rate-limits us, the previous data/github.json is
 * kept and the script exits successfully: a GitHub outage must not block a
 * deploy. It only fails when there is no previous file to fall back on.
 *
 * One subtlety: some projects never press GitHub's merge button. Apache Spark,
 * for example, applies a PR with its own merge script and then closes it, so
 * GitHub reports it as closed-and-not-merged. Such a PR is closed by a commit
 * in the project's own repository, and GitHub records that commit on the
 * "closed" event. This script treats exactly that as a merge (merged_via:
 * "commit"). A PR closed by a person, with no commit, stays closed.
 */

import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { parseFrontMatter } from "./lib/front-matter.mjs";
import { PR_URL, prUrlsOf } from "./lib/contributions.mjs";

const USER = process.env.GH_USER || "vito-lin-dev";
const TOKEN = process.env.GITHUB_TOKEN || "";
const OUTPUT = new URL("../data/github.json", import.meta.url);
const AVATAR_DIR = new URL("../data/avatars/", import.meta.url);

const headers = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": `${USER}-site-builder`,
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} on ${path}: ${(await res.text()).slice(0, 200)}`);
  }
  return res.json();
}

async function readPrevious() {
  try {
    return JSON.parse(await readFile(OUTPUT, "utf8"));
  } catch {
    return null;
  }
}

/* ---------- repositories you own ---------- */

/** Forks, archived and private repos are left out. */
async function getOwnRepos() {
  const raw = await api(`/users/${USER}/repos?per_page=100&sort=pushed`);
  return raw
    .filter((r) => !r.fork && !r.archived && !r.private)
    .map((r) => ({
      name: r.name,
      url: r.html_url,
      homepage: r.homepage || null,
      description: r.description || "",
      language: r.language || null,
      topics: r.topics || [],
      stars: r.stargazers_count,
      forks: r.forks_count,
      pushed_at: r.pushed_at,
      created_at: r.created_at,
    }))
    .sort((a, b) => b.stars - a.stars || b.pushed_at.localeCompare(a.pushed_at));
}

/* ---------- pull requests you opened ---------- */

/** Every PR you authored, all pages. The search API stops at 1,000 results. */
async function searchPullRequests() {
  const q = encodeURIComponent(`author:${USER} type:pr`);
  const items = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await api(`/search/issues?q=${q}&per_page=100&page=${page}&sort=created&order=desc`);
    items.push(...res.items);
    if (res.items.length < 100) break;
  }

  return items.map((it) => {
    const repo = it.repository_url.replace("https://api.github.com/repos/", "");
    const mergedAt = it.pull_request?.merged_at || null;
    return {
      repo,
      owner: repo.split("/")[0],
      title: it.title.trim(),
      url: it.html_url,
      number: it.number,
      created_at: it.created_at,
      closed_at: it.closed_at || null,
      merged_at: mergedAt,
      merged_via: mergedAt ? "github" : null,
      merge_commit: null,
      draft: Boolean(it.draft),
      state: mergedAt ? "merged" : it.state, // merged | open | closed
      upstream: repo.split("/")[0].toLowerCase() !== USER.toLowerCase(),
    };
  });
}

/* ---------- pull requests you reviewed ---------- */

/**
 * Other people's PRs you submitted a review on (approve, comment or request
 * changes), on repositories you do not own. One entry per PR, however many
 * reviews you left on it; a plain comment in the conversation is not a
 * review. Anyone can check the number with the same search on GitHub:
 *   is:pr reviewed-by:<you> -author:<you>
 */
async function searchReviewedPulls() {
  const q = encodeURIComponent(`reviewed-by:${USER} -author:${USER} type:pr`);
  const items = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await api(`/search/issues?q=${q}&per_page=100&page=${page}&sort=created&order=desc`);
    items.push(...res.items);
    if (res.items.length < 100) break;
  }

  return items
    .map((it) => {
      const repo = it.repository_url.replace("https://api.github.com/repos/", "");
      const mergedAt = it.pull_request?.merged_at || null;
      return {
        repo,
        title: it.title.trim(),
        url: it.html_url,
        number: it.number,
        author: it.user?.login || "",
        created_at: it.created_at,
        merged_at: mergedAt,
        state: mergedAt ? "merged" : it.state, // merged | open | closed
      };
    })
    .filter((x) => x.repo.split("/")[0].toLowerCase() !== USER.toLowerCase());
}

/**
 * For a PR GitHub calls closed-not-merged: was it closed by a commit in the
 * same repository? If so, it was merged outside GitHub's merge button.
 */
async function findClosingCommit(pull) {
  const events = await api(`/repos/${pull.repo}/issues/${pull.number}/events?per_page=100`);
  const closed = events.find(
    (e) =>
      e.event === "closed" &&
      e.commit_id &&
      String(e.commit_url || "")
        .toLowerCase()
        .startsWith(`https://api.github.com/repos/${pull.repo.toLowerCase()}/commits/`),
  );
  if (!closed) return null;
  return {
    merged_at: closed.created_at,
    merge_commit: `https://github.com/${pull.repo}/commit/${closed.commit_id}`,
  };
}

/**
 * Resolves closed PRs. A closed PR's history does not change, so a result from
 * a previous run is reused instead of asking GitHub again.
 */
async function resolveClosedPulls(pulls, previous) {
  const known = new Map((previous?.pulls || []).filter((x) => x.closed_checked).map((x) => [x.url, x]));

  for (const pull of pulls) {
    if (pull.state !== "closed") continue;

    const before = known.get(pull.url);
    if (before) {
      Object.assign(pull, {
        state: before.state,
        merged_at: before.merged_at,
        merged_via: before.merged_via,
        merge_commit: before.merge_commit,
        closed_checked: true,
      });
      continue;
    }

    try {
      const commit = await findClosingCommit(pull);
      if (commit) Object.assign(pull, { state: "merged", merged_via: "commit", ...commit });
      pull.closed_checked = true;
    } catch (err) {
      console.warn(`could not check how ${pull.url} was closed: ${err.message}`);
    }
  }
}

/* ---------- the projects you contribute to ---------- */

/** Description and stars of each upstream project, for the open-source page. */
async function getUpstreamRepoInfo(pulls, previous) {
  const before = new Map((previous?.upstream_repos || []).map((r) => [r.repo, r]));
  const names = [...new Set(pulls.filter((x) => x.upstream).map((x) => x.repo))];
  const info = [];
  for (const repo of names) {
    try {
      const r = await api(`/repos/${repo}`);
      info.push({
        repo,
        url: r.html_url,
        description: r.description || "",
        stars: r.stargazers_count,
        archived: r.archived,
      });
    } catch (err) {
      console.warn(`could not read ${repo}: ${err.message}`);
      if (before.has(repo)) info.push(before.get(repo));
    }
  }
  return info;
}

/* ---------- size of each contribution ---------- */

/**
 * Lines added and removed and files changed, per pull request. The search API
 * does not return these, so each PR is read once. A merged PR never changes,
 * so its numbers are reused from the previous run; open PRs are re-read
 * because new commits change them. Closed-and-unmerged PRs are skipped.
 */
async function addDiffStats(pulls, previous) {
  const known = new Map((previous?.pulls || []).filter((x) => x.additions !== undefined).map((x) => [x.url, x]));

  for (const pull of pulls) {
    if (!pull.upstream || pull.state === "closed") continue;

    const before = known.get(pull.url);
    if (before && pull.state === "merged" && before.state === "merged") {
      Object.assign(pull, { additions: before.additions, deletions: before.deletions, changed_files: before.changed_files });
      continue;
    }

    try {
      const pr = await api(`/repos/${pull.repo}/pulls/${pull.number}`);
      Object.assign(pull, { additions: pr.additions, deletions: pr.deletions, changed_files: pr.changed_files });
    } catch (err) {
      console.warn(`could not read the diff size of ${pull.url}: ${err.message}`);
      if (before) Object.assign(pull, { additions: before.additions, deletions: before.deletions, changed_files: before.changed_files });
    }
  }
}

/* ---------- project logos ---------- */

/**
 * Saves each upstream organisation's GitHub avatar as data/avatars/<owner>.png
 * (96 px), so the site serves the logos itself instead of loading them from
 * GitHub on every visit. github.com/<owner>.png is not part of the rate-limited
 * API. A failed download keeps the previous file; the site shows a letter
 * badge for any project without one.
 */
async function saveAvatars(pulls) {
  await mkdir(AVATAR_DIR, { recursive: true });
  const owners = [...new Set(pulls.filter((x) => x.upstream).map((x) => x.owner))];
  for (const owner of owners) {
    try {
      const res = await fetch(`https://github.com/${owner}.png?size=96`, { headers: { "User-Agent": headers["User-Agent"] } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await writeFile(new URL(`${owner.toLowerCase()}.png`, AVATAR_DIR), Buffer.from(await res.arrayBuffer()));
    } catch (err) {
      console.warn(`could not download the avatar of ${owner}: ${err.message}`);
    }
  }
}

/* ---------- pull requests that posts point at ---------- */

async function prUrlsInPosts() {
  const dir = new URL("../posts/", import.meta.url);
  const urls = new Set();
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".md"))) {
    const { meta } = parseFrontMatter(await readFile(new URL(file, dir), "utf8"));
    const { urls: found, invalid } = prUrlsOf(meta.prs);
    found.forEach((url) => urls.add(url));
    invalid.forEach((x) => console.warn(`posts/${file}: "${x}" is not a GitHub pull request URL`));
  }
  return urls;
}

/**
 * Posts can list pull requests they discuss (`prs:`), including other
 * people's. Your own are already in `pulls`; the rest are read here so the
 * post can show their title, author and status. A merged or closed PR never
 * changes, so it is reused from the previous run.
 */
async function getReferencedPulls(ownPulls, previous) {
  const own = new Set(ownPulls.map((x) => x.url));
  const before = new Map((previous?.referenced_pulls || []).map((x) => [x.url, x]));
  const result = [];

  for (const url of await prUrlsInPosts()) {
    if (own.has(url)) continue;
    const cached = before.get(url);
    if (cached && cached.state !== "open") {
      result.push(cached);
      continue;
    }
    const [, repo, number] = url.match(PR_URL);
    try {
      const pr = await api(`/repos/${repo}/pulls/${number}`);
      result.push({
        repo,
        number: Number(number),
        url,
        title: pr.title.trim(),
        author: pr.user?.login || "",
        state: pr.merged_at ? "merged" : pr.state,
        draft: Boolean(pr.draft),
        created_at: pr.created_at,
        merged_at: pr.merged_at,
        additions: pr.additions,
        deletions: pr.deletions,
        changed_files: pr.changed_files,
      });
    } catch (err) {
      console.warn(`could not read ${url}: ${err.message}`);
      if (cached) result.push(cached);
    }
  }
  return result;
}

/* ---------- run ---------- */

const previous = await readPrevious();

try {
  const [repos, pulls, reviewed, profile] = await Promise.all([getOwnRepos(), searchPullRequests(), searchReviewedPulls(), api(`/users/${USER}`)]);
  await resolveClosedPulls(pulls, previous);
  await addDiffStats(pulls, previous);
  const referencedPulls = await getReferencedPulls(pulls, previous);
  const upstreamRepos = await getUpstreamRepoInfo(pulls, previous);
  await saveAvatars(pulls);

  const data = {
    generated_at: new Date().toISOString(),
    user: {
      login: profile.login,
      name: profile.name,
      bio: profile.bio,
      avatar: profile.avatar_url,
      location: profile.location,
      followers: profile.followers,
      url: profile.html_url,
    },
    repos,
    upstream_repos: upstreamRepos,
    referenced_pulls: referencedPulls,
    pulls,
    reviewed,
  };

  await writeFile(OUTPUT, JSON.stringify(data, null, 2) + "\n");

  const count = (state) => pulls.filter((x) => x.upstream && x.state === state).length;
  console.log(
    `Wrote data/github.json — ${repos.length} repos, ${pulls.length} PRs ` +
      `(upstream: ${count("merged")} merged, ${count("open")} open, ${count("closed")} closed), ${reviewed.length} reviewed.`,
  );
} catch (err) {
  if (!previous) throw err;
  console.warn(`GitHub fetch failed, keeping the previous data/github.json (from ${previous.generated_at}).`);
  console.warn(err.message);
}
