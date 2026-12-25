---
id: ai-news-sources
type: domain
title: News → AI — the AI labs' and outlets' feeds, the keyword rule, terms
status: living
updated: 2026-12-25
related:
  - "[[SPEC-0020-weekly-letter]]"
  - "[[SPEC-0013-news-radar-redesign]]"
  - "[[radar-sources]]"
  - "[[news-and-radar-sources]]"
  - "[[sentiment-sources]]"
---

# News → AI sources

Checked 2026-12-12 with the job's generic User-Agent. All owner-only (`shareable = false`, D-026); only title, link,
source, category and date are stored. No arXiv (owner, 2026-12-12). Google, Mistral and NVIDIA were added by the owner
on 2026-12-22 ([[SPEC-0020-weekly-letter]] REQ-2011): their terms were read that day (the wording is quoted in
[the evidence file](../specs/evidence/2026-12-22-weekly-letter-probe.md), §6) and their feeds were checked again on
2026-12-25. NVIDIA's feed is its whole blog, so only its posts that pass the keyword rule below are shown on the tab
and offered to the Weekly's writer; all of them are stored, and the Digest reads them all. These three are read as
Investing's outlets are (`AI_OUTLETS`): last, and from their own site alone.

| Source | Feed | Items on 2026-12-12 | Terms |
|---|---|---|---|
| OpenAI | `https://openai.com/news/rss.xml` (newest 20 kept) | 20 | https://openai.com/policies/terms-of-use/ |
| Google DeepMind | `https://deepmind.google/blog/rss.xml` (newest 20) | 20 | https://policies.google.com/terms |
| Google, the blog's AI section (`googleai`) | `https://blog.google/technology/ai/rss/`, which sends on to the blog's new address (newest 20) | 20, on 2026-12-25 | https://policies.google.com/terms |
| Mistral (`mistral`) | `https://mistral.ai/rss.xml`, which sends on to `/news/rss` (every post; newest 20) | 101, on 2026-12-25 | https://mistral.ai/legal/ — no terms for the website's content were found |
| NVIDIA (`nvidia`) | `https://blogs.nvidia.com/feed/`, the whole blog (newest 20) | 18, on 2026-12-25 | https://www.nvidia.com/en-us/about-nvidia/terms-of-service/ |
| MIT Technology Review | `https://www.technologyreview.com/topic/artificial-intelligence/feed` | 10 | https://www.technologyreview.com/terms-of-service/ |
| Ars Technica | `https://arstechnica.com/ai/feed/` | 20 | https://www.condenast.com/user-agreement |
| The Verge | `https://www.theverge.com/rss/ai-artificial-intelligence/index.xml` (Atom) | 10 | https://www.voxmedia.com/legal/terms-of-use |

## Skipped

- **Anthropic** — no RSS feed (404).
- **Meta AI** — `ai.meta.com/blog/rss` returns a web page; the newsroom's AI category feed is 404 and its main feed
  carries no AI items.

## Finnhub headlines and the rule

Finnhub's market headlines ([[news-and-radar-sources]]) join the tab when they match one keyword rule
(`web/lib/ai-news.json`, read by the site and by `ingest/ai_news.py`): AI, artificial intelligence, LLM, generative,
OpenAI, Anthropic, DeepMind, Nvidia, GPU, data centre, chips (not "blue chips"), semiconductors, agentic and the like.

## Topics

Keyword rules in `web/lib/ai-news.ts`, policy first, then finance, stocks and capex, then models and labs; a lab's own
post that names none counts as Models & labs. On the 80 feed items of 2026-12-12: Models & labs 60 %, AI stocks &
capex 11 %, Policy & regulation 10 %, AI in finance 1 %, Other 18 %. Finnhub's AI headlines were not in that count
(the key is a secret the agent does not read).

## Sentiment

The morning digest scores up to 15 AI headlines (newest three days, not already among the market top 20) with the
existing per-headline scorer ([[sentiment-sources]]); they are never a cause and never count in the market panel.
