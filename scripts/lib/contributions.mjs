/**
 * Turns the raw pull requests in data/github.json plus the hand-written
 * descriptions in data/projects.json into the list of projects the site shows.
 *
 * Rules, in one place:
 *   - Only pull requests on other people's repositories count.
 *   - merged    = merged on GitHub, or closed by a merge commit (see fetch-github.mjs).
 *   - in review = open and not a draft. The site labels these "Open": GitHub
 *     cannot tell us whether a reviewer has looked yet.
 *   - Closed without merging is never shown or counted.
 *   - A project with nothing merged and nothing in review is not shown.
 *   - reviewed  = someone else's PR I submitted a review on (see buildReviews).
 *     It is shown and counted, but it does not make a project appear and it
 *     does not change the order.
 *   - Order: most pull requests first (merged plus in review); with the same
 *     number, the project with the more recent activity first. The order of
 *     data/projects.json plays no part.
 */

/** `vllm-project/vllm` → `vllm-project-vllm`: the project's page is /oss/vllm-project-vllm/. */
export const anchorOf = (repo) => repo.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/**
 * Other people's pull requests I reviewed, newest first, without hidden
 * repos. This is the site-wide total; a project's own share is
 * `project.reviewed`. A repo where I only reviewed counts here and has no
 * project page.
 */
export function buildReviews(github, config) {
  const hidden = new Set((config.hideRepos || []).map((r) => r.toLowerCase()));
  return (github.reviewed || [])
    .filter((pull) => !hidden.has(pull.repo.toLowerCase()))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

/**
 * A GitHub repo description cut down to one short line, for a project that
 * has no hand-written `what` in data/projects.json: emoji and a leading
 * "Name: " are dropped, and anything past `max` characters is cut at a word
 * with an ellipsis. Upstream descriptions are written as marketing copy; the
 * card only needs to say what the project is.
 */
export function shortDescription(text, max = 80) {
  const clean = String(text || "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\w .-]{1,30}:\s+/, "");
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max + 1).replace(/\s+\S*$/, "").replace(/[\s,;:.-]+$/, "")}…`;
}

export function buildContributions(github, config) {
  const listed = config.projects || [];
  const hidden = new Set((config.hideRepos || []).map((r) => r.toLowerCase()));
  const overrides = new Map((config.pullOverrides || []).map((o) => [o.url, o]));
  const repoInfo = new Map((github.upstream_repos || []).map((r) => [r.repo.toLowerCase(), r]));

  const pulls = (github.pulls || [])
    .filter((pull) => pull.upstream && !hidden.has(pull.repo.toLowerCase()))
    .map((pull) => {
      const override = overrides.get(pull.url);
      return override ? { ...pull, state: override.state, merge_commit: override.evidence || pull.merge_commit } : pull;
    });

  const reviews = buildReviews(github, config);

  const byRepo = new Map();
  for (const pull of pulls) {
    const key = pull.repo.toLowerCase();
    if (!byRepo.has(key)) byRepo.set(key, []);
    byRepo.get(key).push(pull);
  }

  const projects = [];
  for (const [key, repoPulls] of byRepo) {
    const merged = repoPulls
      .filter((x) => x.state === "merged")
      .sort((a, b) => String(b.merged_at).localeCompare(String(a.merged_at)));
    const inReview = repoPulls
      .filter((x) => x.state === "open" && !x.draft)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (!merged.length && !inReview.length) continue;

    const repo = repoPulls[0].repo;
    const entry = listed.find((p) => p.repo.toLowerCase() === key) || {};
    const info = repoInfo.get(key) || {};

    const dates = [...merged.map((x) => x.merged_at), ...inReview.map((x) => x.created_at)].filter(Boolean);
    const sum = (list, key) => list.reduce((n, x) => n + (x[key] || 0), 0);

    projects.push({
      repo,
      anchor: anchorOf(repo),
      owner: repo.split("/")[0],
      url: info.url || `https://github.com/${repo}`,
      what: entry.what || shortDescription(info.description),
      stars: info.stars || 0,
      mine: entry.mine || "",
      merged,
      inReview,
      reviewed: reviews.filter((x) => x.repo.toLowerCase() === key),
      // Size of the merged work: what actually landed upstream.
      additions: sum(merged, "additions"),
      deletions: sum(merged, "deletions"),
      files: sum(merged, "changed_files"),
      // Some merges are not visible to GitHub's is:merged filter (merged by commit).
      githubFilterWorks: merged.every((x) => x.merged_via !== "commit"),
      // The most recent merge or opened pull request.
      latest: dates.sort().at(-1) || "",
    });
  }

  const total = (project) => project.merged.length + project.inReview.length;
  return projects.sort((a, b) => total(b) - total(a) || b.latest.localeCompare(a.latest));
}

/** A GitHub pull request URL: https://github.com/<owner>/<repo>/pull/<n> */
export const PR_URL = /^https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)$/;

/**
 * The `prs:` front matter of a post: PR URLs separated by commas or spaces.
 * @returns {{ urls: string[], invalid: string[] }}
 */
export function prUrlsOf(value) {
  const items = String(value || "").split(/[\s,]+/).filter(Boolean);
  return { urls: items.filter((x) => PR_URL.test(x)), invalid: items.filter((x) => !PR_URL.test(x)) };
}
