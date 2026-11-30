import { test } from "node:test";
import assert from "node:assert/strict";
import { buildContributions, anchorOf, prUrlsOf } from "../lib/contributions.mjs";

/** A pull request as fetch-github.mjs stores it. */
const pr = (repo, number, state, extra = {}) => ({
  repo,
  owner: repo.split("/")[0],
  number,
  url: `https://github.com/${repo}/pull/${number}`,
  title: `PR ${number}`,
  created_at: `2026-11-${String(number % 28 + 1).padStart(2, "0")}T00:00:00Z`,
  merged_at: state === "merged" ? `2026-11-${String(number % 28 + 1).padStart(2, "0")}T12:00:00Z` : null,
  state,
  draft: false,
  upstream: true,
  ...extra,
});

const github = {
  upstream_repos: [{ repo: "vllm-project/vllm", url: "https://github.com/vllm-project/vllm", description: "from GitHub", stars: 97000 }],
  pulls: [
    pr("vllm-project/vllm", 1, "merged", { additions: 10, deletions: 2, changed_files: 1 }),
    pr("vllm-project/vllm", 2, "open"),
    pr("vllm-project/vllm", 3, "open", { draft: true }),
    pr("vllm-project/vllm", 4, "closed"),
    pr("apache/spark", 5, "merged", { merged_via: "commit", merge_commit: "https://github.com/apache/spark/commit/abc" }),
    pr("google/rrg", 6, "closed"),
    pr("lgadi/old", 7, "merged"),
    pr("vito-lin-dev/profile", 8, "merged", { upstream: false }),
    pr("flashinfer-ai/flashinfer", 9, "open"),
  ],
};

const config = {
  projects: [
    { repo: "apache/spark", status: "past", mine: "tests" },
    { repo: "vllm-project/vllm", status: "active", what: "engine", mine: "Rust frontend" },
  ],
  hideRepos: ["lgadi/old"],
  pullOverrides: [],
};

const byRepo = (list) => Object.fromEntries(list.map((x) => [x.repo, x]));

test("merged and in-review are counted separately; drafts and closed PRs are not counted", () => {
  const vllm = byRepo(buildContributions(github, config))["vllm-project/vllm"];
  assert.deepEqual(vllm.merged.map((x) => x.number), [1]);
  assert.deepEqual(vllm.inReview.map((x) => x.number), [2]);
});

test("a PR closed by a merge commit (Apache's merge script) counts as merged", () => {
  const spark = byRepo(buildContributions(github, config))["apache/spark"];
  assert.equal(spark.merged.length, 1);
  assert.equal(spark.githubFilterWorks, false); // GitHub's is:merged filter cannot see it
});

test("projects with only closed PRs, hidden repos and my own repos are left out", () => {
  const repos = buildContributions(github, config).map((x) => x.repo);
  assert.equal(repos.includes("google/rrg"), false);
  assert.equal(repos.includes("lgadi/old"), false);
  assert.equal(repos.includes("vito-lin-dev/profile"), false);
});

test("listed projects come first in their listed order; others follow as 'other'", () => {
  const list = buildContributions(github, config);
  assert.deepEqual(list.map((x) => [x.repo, x.status]), [
    ["apache/spark", "past"],
    ["vllm-project/vllm", "active"],
    ["flashinfer-ai/flashinfer", "other"],
  ]);
});

test("hand-written text wins over GitHub's description; sizes add up over merged PRs only", () => {
  const vllm = byRepo(buildContributions(github, config))["vllm-project/vllm"];
  assert.equal(vllm.what, "engine");
  assert.equal(vllm.mine, "Rust frontend");
  assert.equal(vllm.stars, 97000);
  assert.deepEqual([vllm.additions, vllm.deletions, vllm.files], [10, 2, 1]);
});

test("a pull override can mark a PR merged when GitHub cannot tell", () => {
  const withOverride = { ...config, pullOverrides: [{ url: "https://github.com/google/rrg/pull/6", state: "merged" }] };
  const rrg = byRepo(buildContributions(github, withOverride))["google/rrg"];
  assert.equal(rrg.merged.length, 1);
});

test("anchorOf makes the project page slug", () => {
  assert.equal(anchorOf("vllm-project/vllm"), "vllm-project-vllm");
  assert.equal(anchorOf("NVIDIA/NVSentinel"), "nvidia-nvsentinel");
});

test("prUrlsOf splits on commas and spaces and rejects non-PR URLs", () => {
  const { urls, invalid } = prUrlsOf(
    "https://github.com/vllm-project/vllm/pull/1, https://github.com/llm-d/llm-d-router/pull/2 https://github.com/vllm-project/vllm/issues/3",
  );
  assert.deepEqual(urls, ["https://github.com/vllm-project/vllm/pull/1", "https://github.com/llm-d/llm-d-router/pull/2"]);
  assert.deepEqual(invalid, ["https://github.com/vllm-project/vllm/issues/3"]);
  assert.deepEqual(prUrlsOf(undefined), { urls: [], invalid: [] });
});
