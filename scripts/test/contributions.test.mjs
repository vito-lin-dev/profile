import { test } from "node:test";
import assert from "node:assert/strict";
import { shortDescription, buildContributions, buildReviews, anchorOf, prUrlsOf } from "../lib/contributions.mjs";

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
    { repo: "apache/spark", mine: "tests" },
    { repo: "vllm-project/vllm", what: "engine", mine: "Rust frontend" },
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

test("projects are ordered by pull request count, merged plus in review; the config order plays no part", () => {
  // vllm has 1 merged + 1 in review; flashinfer (PR 9, the 10th) and spark (PR 5, the 6th) have one each.
  const list = buildContributions(github, config);
  assert.deepEqual(list.map((x) => x.repo), ["vllm-project/vllm", "flashinfer-ai/flashinfer", "apache/spark"]);
  assert.equal("status" in list[0], false);
  assert.equal("position" in list[0], false);
});

test("with the same number of pull requests, the more recently active project comes first", () => {
  const at = (day) => ({ created_at: `2026-10-${day}T00:00:00Z`, merged_at: `2026-10-${day}T12:00:00Z` });
  const tied = {
    pulls: [
      pr("a/older", 1, "merged", at("05")),
      pr("a/older", 2, "merged", at("06")),
      pr("b/newer", 3, "merged", at("01")),
      // An open pull request counts by the day it was opened.
      pr("b/newer", 4, "open", { created_at: "2026-10-20T00:00:00Z" }),
      pr("c/busiest", 5, "merged", at("02")),
      pr("c/busiest", 6, "merged", at("03")),
      pr("c/busiest", 7, "open", { created_at: "2026-10-04T00:00:00Z" }),
    ],
  };
  const list = buildContributions(tied, { projects: [{ repo: "a/older" }] });
  assert.deepEqual(list.map((x) => x.repo), ["c/busiest", "b/newer", "a/older"]);
  assert.deepEqual(list.map((x) => x.latest.slice(0, 10)), ["2026-10-04", "2026-10-20", "2026-10-06"]);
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

/** Someone else's pull request I reviewed, as fetch-github.mjs stores it. */
const review = (repo, number, day, state = "open") => ({
  repo,
  number,
  url: `https://github.com/${repo}/pull/${number}`,
  title: `Review ${number}`,
  author: "someone",
  created_at: `2026-11-${day}T00:00:00Z`,
  merged_at: null,
  state,
});

const withReviews = {
  ...github,
  reviewed: [
    review("vllm-project/vllm", 101, "03"),
    review("vllm-project/vllm", 102, "09", "merged"),
    review("kubernetes/kubernetes", 103, "05"),
    review("lgadi/old", 104, "06"),
  ],
};

test("reviews are counted site-wide, newest first, without hidden repos", () => {
  const reviews = buildReviews(withReviews, config);
  assert.deepEqual(reviews.map((x) => x.number), [102, 103, 101]);
  assert.deepEqual(buildReviews(github, config), []); // data fetched before reviews existed
});

test("a project carries its own reviews; a repo with reviews only gets no project and no boost in order", () => {
  const list = buildContributions(withReviews, config);
  const vllm = byRepo(list)["vllm-project/vllm"];
  assert.deepEqual(vllm.reviewed.map((x) => x.number), [102, 101]);
  assert.deepEqual(byRepo(list)["apache/spark"].reviewed, []);
  assert.equal(list.some((x) => x.repo === "kubernetes/kubernetes"), false);
  assert.deepEqual(list.map((x) => x.repo), buildContributions(github, config).map((x) => x.repo));
});

test("a repo description is cut to one short line: no emoji, no leading name, an ellipsis at a word", () => {
  assert.equal(shortDescription("FlashInfer: Kernel Library for LLM Serving"), "Kernel Library for LLM Serving");
  const long = shortDescription(
    "🤗 Transformers: the model-definition framework for state-of-the-art machine learning models in text, vision, audio, and multimodal models, for both inference and training. ",
  );
  assert.equal(long, "the model-definition framework for state-of-the-art machine learning models in…");
  assert.ok(long.length <= 81);
  assert.equal(shortDescription("Distributed data processing engine"), "Distributed data processing engine");
  assert.equal(shortDescription(undefined), "");
});
