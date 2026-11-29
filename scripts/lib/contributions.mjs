/**
 * Turns the raw pull requests in data/github.json plus the hand-written
 * descriptions in data/projects.json into the list of projects the site shows.
 *
 * Rules, in one place:
 *   - Only pull requests on other people's repositories count.
 *   - merged    = merged on GitHub, or closed by a merge commit (see fetch-github.mjs).
 *   - in review = open and not a draft.
 *   - Closed without merging is never shown or counted.
 *   - A project with nothing merged and nothing in review is not shown.
 *   - Projects listed in data/projects.json come first, in that order. Any other
 *     project shows up automatically after them, busiest first, as "other".
 */

/** `vllm-project/vllm` → `vllm-project-vllm`: the project's page is /oss/vllm-project-vllm/. */
export const anchorOf = (repo) => repo.toLowerCase().replace(/[^a-z0-9]+/g, "-");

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
    const position = listed.findIndex((p) => p.repo.toLowerCase() === key);
    const entry = position >= 0 ? listed[position] : {};
    const info = repoInfo.get(key) || {};

    const dates = [...merged.map((x) => x.merged_at), ...inReview.map((x) => x.created_at)].filter(Boolean);
    const sum = (list, key) => list.reduce((n, x) => n + (x[key] || 0), 0);

    projects.push({
      repo,
      anchor: anchorOf(repo),
      owner: repo.split("/")[0],
      url: info.url || `https://github.com/${repo}`,
      status: entry.status || "other",
      what: entry.what || info.description || "",
      stars: info.stars || 0,
      mine: entry.mine || "",
      merged,
      inReview,
      // Size of the merged work: what actually landed upstream.
      additions: sum(merged, "additions"),
      deletions: sum(merged, "deletions"),
      files: sum(merged, "changed_files"),
      // Some merges are not visible to GitHub's is:merged filter (merged by commit).
      githubFilterWorks: merged.every((x) => x.merged_via !== "commit"),
      latest: dates.sort().at(-1) || "",
      position: position >= 0 ? position : Infinity,
    });
  }

  return projects.sort(
    (a, b) =>
      a.position - b.position ||
      b.merged.length - a.merged.length ||
      b.inReview.length - a.inReview.length ||
      b.latest.localeCompare(a.latest),
  );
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
