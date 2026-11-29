---
title: ""
date: 2026-01-01
summary: ""
draft: true
---

<!--
  Created by: node scripts/new-post.mjs "Title" [--series "Series name"]
  HTML comments like this one are removed at build time, so they never ship.

  title        State the finding, not the topic. Someone searching has a symptom,
               not a curiosity: "Why cuTile's tutorial imports fail" beats
               "Notes on cuTile". Under about 70 characters.
  date         Publish date, YYYY-MM-DD. Shown in the list and used for ordering.
  summary      One or two sentences for a stranger deciding whether to read. Also
               the RSS description, the Google snippet, the social card text and
               the LinkedIn draft.
  draft        Remove this line to publish.

  Optional:
  linkedin     Added after you post on LinkedIn:
               node scripts/linkedin-meta.mjs "<url>" posts/this-file.md
  series       Series name. series_part is its 1-based position.
  featured     true to list it under "Selected writing" on the homepage.
  area         serving | routing | platform | systems: listed as evidence under
               that area on the About page (ids in data/profile.json).
  kind         note: listed under Notes instead of Investigations. Leave it out
               for an original investigation.
  prs          PR URLs this post discusses, comma-separated. Shown at the top of
               the post with live status and size; other people's show their
               author. Example:
               prs: https://github.com/llm-d/llm-d-router/pull/4433, https://github.com/vllm-project/vllm/pull/59368
  updated      YYYY-MM-DD of a substantive revision (search engines see it).
-->

Open with the problem as the reader met it, in one or two sentences. What you were
doing, what broke. No hook, no preamble — the feed needed those, a page does not.

## What actually happened

The error, verbatim. This is the part a LinkedIn post could not hold, and the reason
this page deserves to exist:

```
paste the real output here
```

Then the diagnosis. Why the obvious reading of that message is wrong, and what the
real cause was. Version numbers matter here — they are what makes a page findable and
trustworthy two years from now.

## The fix

```bash
the actual commands, or the diff
```

If this became a patch, link it: [PR title](https://github.com/owner/repo/pull/0).
That link is the whole point of the site.

## What I would tell myself

One paragraph. The general lesson, or the assumption that cost you the afternoon.
Skip this section if you have nothing real to say — a short honest post beats a padded
one.
