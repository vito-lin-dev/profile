import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLinkedInUrl, taipeiDate } from "../lib/linkedin.mjs";

// Real ids from published posts; the dates are the ones in their front matter.
const SHARE_ID = "7488609697684717568"; // PagedAttention notes, 2026-07-30
const ACTIVITY_ID = "7441457904911630336"; // vector addition, 2026-03-22

test("the share-sheet link is reduced to the feed permalink", () => {
  const r = parseLinkedInUrl(`https://www.linkedin.com/posts/vito-lin-dev_vllm-cuda-share-${SHARE_ID}-CeRT/?utm_source=share&utm_medium=member_desktop`);
  assert.equal(r.permalink, `https://www.linkedin.com/feed/update/urn:li:share:${SHARE_ID}/`);
  assert.equal(r.kind, "share");
});

test("activity, ugcPost, feed and URL-encoded embed links", () => {
  const cases = {
    [`https://www.linkedin.com/posts/x_slug-activity-${ACTIVITY_ID}-abcd`]: `urn:li:activity:${ACTIVITY_ID}`,
    [`https://www.linkedin.com/posts/x_slug-ugcPost-${ACTIVITY_ID}-abcd`]: `urn:li:ugcPost:${ACTIVITY_ID}`,
    [`https://www.linkedin.com/feed/update/urn:li:activity:${ACTIVITY_ID}/`]: `urn:li:activity:${ACTIVITY_ID}`,
    [`https://www.linkedin.com/embed/feed/update/urn%3Ali%3Ashare%3A${SHARE_ID}`]: `urn:li:share:${SHARE_ID}`,
  };
  for (const [url, urn] of Object.entries(cases)) {
    assert.equal(parseLinkedInUrl(url).permalink, `https://www.linkedin.com/feed/update/${urn}/`, url);
  }
});

test("the publish date comes out of the id, in Taipei time", () => {
  assert.equal(taipeiDate(parseLinkedInUrl(`https://www.linkedin.com/feed/update/urn:li:share:${SHARE_ID}/`).publishedMs), "2026-07-30");
  assert.equal(taipeiDate(parseLinkedInUrl(`https://www.linkedin.com/feed/update/urn:li:activity:${ACTIVITY_ID}/`).publishedMs), "2026-03-22");
});

test("Articles keep their own URL, without tracking parameters, and have no date", () => {
  const r = parseLinkedInUrl("https://www.linkedin.com/pulse/pretraining-fine-tuning-nanogpt-124m-from-scratch-vito-lin-7tn4c?trk=x");
  assert.equal(r.permalink, "https://www.linkedin.com/pulse/pretraining-fine-tuning-nanogpt-124m-from-scratch-vito-lin-7tn4c");
  assert.equal(r.publishedMs, null);
});

test("anything that is not a LinkedIn post or article is rejected", () => {
  for (const url of ["", "https://example.com/x", "https://www.linkedin.com/in/vito-lin-dev", "not a url"]) {
    assert.equal(parseLinkedInUrl(url), null, url);
  }
});
