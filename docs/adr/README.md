---
id: adr-index
type: guide
title: არქიტექტურული გადაწყვეტილებები (ADR) — ინდექსი
---

# არქიტექტურული გადაწყვეტილებები (ADR)

ADR (Architecture Decision Record — არქიტექტურული გადაწყვეტილების ჩანაწერი) ინახავს ყოველ ძირეულ გადაწყვეტილებას: რა პრობლემა იყო, რა ვარიანტები განვიხილეთ, რა ავირჩიეთ და რა ფასად. ახალს წერს `/adr` skill, სტატუსით `proposed`. გადაწყვეტს მხოლოდ მფლობელი: `/approve adr N` (accepted) ან `/approve reject adr N მიზეზი` (rejected). მიღებული ADR აღარ იცვლება — თუ გადაწყვეტილება იცვლება, იწერება ახალი ADR ველით `supersedes`, და მისი დამტკიცებისას ძველი ავტომატურად ხდება `superseded`.

| ADR | სათაური | სტატუსი |
|---|---|---|
| [[ADR-0001-foundation-and-sdlc-loop]] | საძირკველი და სამუშაო ციკლი | proposed |
| [[ADR-0002-memory-layers-and-session-distribution]] | მეხსიერების ფენები და სესიის შეჯამების განაწილება | proposed |
| [[ADR-0003-context-graph-obsidian]] | კონტექსტის გრაფი (Obsidian + context_graph.py) | proposed |
| [[ADR-0004-harness-permissions-hooks-guard]] | Harness — წვდომები, აკრძალვები, hook-ები, guard | proposed |
| [[ADR-0005-maker-checker-orchestration]] | ორკესტრაცია ორ ეტაპად — ჯერ მხოლოდ Claude, შემდეგ Fable, GPT და სხვები (გამორთული) | proposed |
| [[ADR-0006-deterministic-gates-and-evals]] | დეტერმინისტული კარიბჭეები და evals | proposed |
| [[ADR-0007-ai-security-and-observability]] | AI უსაფრთხოება და დაკვირვება — ფენები აგენტის ყოველ მოქმედებაზე | proposed |
| [[ADR-0008-task-intake-size-risk-model]] | დავალების მიმღები — ზომა, რისკი და მოდელი ერთ გადაწყვეტილებად (Jev; ჯერ აუშენებელი) | proposed |
| [[ADR-0009-decision-model-dispatcher]] | Decision model — დისპეჩერი (Jev): რომელ Claude-მოდელს გადაეცეს დავალება (გამორთული) | proposed |
| [[ADR-0010-prompt-cache-and-cost]] | ქეშირება და ხარჯი — გაზომვა ძრავში, statusline ნაგულისხმევად, სესიისა და subagent-ების ჩვევები | proposed |
| [[ADR-0011-idea-first-stage-conductor]] | იდეით დაწყება — ეტაპების გამტარი, პირველი გაშვების თვითაწყობა და ძრავის ADR-ები რიგის გარეშე | proposed |
| [[ADR-0012-ai-product-foundation-guarantee]] | AI-პროდუქტის ძლიერი საძირკველი — evals, მეხსიერება, guardrails ნაგულისხმევად | proposed |
| [[ADR-0013-sdlc-loop-2026-upgrade]] | სამუშაო ციკლის 2026-ის განახლება — evals სპეციფიკაციასთან და „გაშვება + დაკვირვების" ეტაპი | proposed |
| [[ADR-0014-harness-hardening]] | Harness-ის გამკვრივება — კარიბჭის ფაილების ნებართვა, ჩავარდნილი guard-ის დაბლოკვა, sandbox-ის მდგომარეობა | proposed |
| [[ADR-0015-permission-windows-only-where-a-person-decides]] | ნებართვის ფანჯარა მხოლოდ იქ, სადაც ადამიანს გადაწყვეტა შეუძლია — ძრავის ფაილებს მანქანა იცავს (ცვლის ADR-0014-ს; გაზომილია 2026-11-07, Claude Code 2.1.319: `tools/`-ისა და `.githooks/`-ის ფანჯრები მოიხსნა, `.claude/`-ის შიგნით კი ფანჯარას Claude Code თავად ინარჩუნებს, ჩვენი სიის მიუხედავად — „დადასტურების" ორი მოლოდინი ასე არ სრულდება) | proposed |
| [[ADR-0017-memory-hierarchy-and-dreaming]] | მეხსიერების იერარქია და „სიზმარი" — პატარა ზედა ფენა, შემოწმებადი მტკიცებები, ჩანაწერებში ძებნა (Anthropic-ის სტატიიდან, 2026-11-08; I ნაწილი — გაკვეთილების ინდექსი და თითოს ცალკე ამბავი — აშენებულია, II–V ჯერ არა) | proposed |
| [[ADR-0018-agentic-graph-layers-and-bridges]] | აგენტური გრაფი ყოველ პროექტში — ცოდნა, კოდი და მოქმედებები ერთ გრაფში, ფენებს შორის ხიდებით, მხოლოდ მანქანური ამოკითხვით (ჯერ აუშენებელი; აშენება ADR-0017-ის შემდეგ) | proposed |
| [[ADR-0100-stack-and-hosting]] | Stack and hosting — Next.js + Tailwind on Vercel, Supabase, Python daily job on GitHub Actions (project) | proposed |
| [[ADR-0101-data-and-access-model]] | Data and access model — point-in-time tables, registry, roles, row-level security, sharing flag, AI role, daily schedule (project) | proposed |
| [[ADR-0102-portfolio-records-and-dispatch-token]] | Portfolio records — owner-editable tables, owner-only registry rows, the site's first server secret (project) | proposed |
| [[ADR-0103-scheduler-supabase-pg-cron]] | Scheduler — Supabase pg_cron + pg_net start the GitHub workflows; GitHub cron stays as a late backup (project) | proposed |
| [[ADR-0104-cross-request-data-cache]] | Cross-request data cache — stored data kept between requests, keyed by role and filled with the reader's own database rights (project; proposed with Phase 0's measurements, nothing built) | proposed |
| [[ADR-0105-sales-table-and-raw-close-storage]] | Sales table and raw-close storage — `portfolio.sales` with a holding check; raw close and split ratio in their own append-only table next to the adjusted close (project; for SPEC-0015, nothing built) | accepted |
| [[ADR-0106-closes-in-one-answer]] | Closes in one database answer — `markets.closes(ids, since)` returns the closes of several series as one JSON value with the caller's own rights (project; the decision only — the migration and the code are prepared on draft PR #119, which is being split into a migration PR and a code PR) | accepted |
| [[ADR-0107-percent-only-weekly-portfolio-return]] | A percent-only reading of one portfolio's return for the Weekly letter — the site computes two percentages for a week under the owner's session and shows them by code; the job and the writer read nothing of the portfolio, ADR-0102 unchanged (project; for SPEC-0020, nothing built) | proposed |
| [[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]] | Issue storage — three append-only tables in `markets` carry every kind of issue (regulatory, weekly); the job writes, the owner reads, nobody else gets a row, nothing is deleted (project; for SPEC-0019 and SPEC-0020, nothing built) | proposed |
| [[ADR-0109-one-newsletter-workflow-schedule-and-generate]] | One newsletter workflow for every kind — Supabase's scheduler on the 3rd at 04:30 UTC, two GitHub backups, a hand start and the site's Generate; one writer at a time; no new secret (project; for SPEC-0019, nothing built) | proposed |
| [[ADR-0110-one-guard-core-and-the-writers-boundary]] | One guard core for the Digest and every kind of issue, and a per-source mark in code for what may be given to the writer — FINMA: no, until its terms are clear (project; for SPEC-0019, nothing built) | proposed |
| [[ADR-0111-skip-tick-box-is-a-column-of-the-request-row]] | The tick box "Skip what I already have" is one new column of the request row — an additive migration; the workflow keeps its four inputs and the period keeps its two date columns (project; for SPEC-0022, nothing built) | proposed |
| [[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]] | Emerging Markets figures — a source's failure is a note and not a red run, IMF forecasts are registry series of their own, the country list stays in the code (project; for SPEC-0018 step B, nothing built; 0111 and 0112 are on other branches) | proposed |
| [[ADR-0114-country-analysis-storage-and-who-reads-it]] | Country analysis storage — the text and the facts given to the writer in two append-only tables; the database decides who reads a text from the sources it rests on (project; for SPEC-0018 step D, nothing built) | proposed |
| [[ADR-0115-country-analysis-workflow]] | The country analysis has its own workflow, started by hand or by the site's Generate — no schedule, no new secret (project; for SPEC-0018 step D, nothing built) | proposed |
| [[ADR-0116-research-reads-the-web-behind-code]] | Research — the provider's search, our own document reader, its own workflow that seals what it passes on, and a check by code before storing; three new secrets (project; for SPEC-0025, nothing built) | accepted |
| [[ADR-0118-research-uses-the-ingest-role-and-machine-made-keys]] | Research — no separate database role: the prepare and store jobs use the ingest role with three rights on the two tables; the two sealing keys made by one reviewed script; replaces those points of ADR-0116 and says what gets weaker (project; for SPEC-0025) | proposed |
| [[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]] | Research — every session a named specialist with a versioned method file, and a separate reviewer that can only remove or mark a statement; adds to ADR-0116 (project; for SPEC-0025, nothing built) | proposed |
| [[ADR-0119-company-figures-one-store-for-three-ways-in]] | Company figures — one set of tables in a `companies` schema for all three ways in (the SEC, filings.xbrl.org, an uploaded PDF); every figure carries its document, its place in it and its date; measures are calculated by the Python job and stored; only an uploaded file is ever deleted (project; for SPEC-0026) | accepted |
| [[ADR-0120-valuation-is-calculated-by-python-beside-the-site]] | The valuation is calculated by the Python engine itself when the page asks, as a small calculation service beside the site; the site prints the engine's text and calculates nothing; no result is stored, except the dated records named in [[ADR-0121-what-the-owner-may-confirm-on-a-company]] point 14, which replaces those words of its point 4 (project; for SPEC-0027) | accepted |
| [[ADR-0121-what-the-owner-may-confirm-on-a-company]] | What the owner may confirm or correct on a company (kind, countries, a line under the company's own name, a figure from a PDF) is stored as his own choice beside what the program found, and wins | accepted |

ეს ჩვიდმეტი ADR ძრავის გადაწყვეტილებებია: ძრავის ავტორმა ისინი 2026 წლის სექტემბერ–ნოემბერში დაწერა და ყოველ ახალ პროექტს ნაკრებთან ერთად მოჰყვება. ყველა მათგანს frontmatter-ში აქვს `scope: engine` — ეს ძრავის საკუთარი სამუშაო წესებია, ამიტომ ეტაპების გამტარი მათ არ ითვლის და შენგან დამტკიცებას არ ელოდება ([[ADR-0011-idea-first-stage-conductor]]); თუ მაინც გინდა რომელიმეს მიღება ან უარყოფა, `/approve adr N` მუშაობს. ტექსტებში დარჩენილი ციტატები ავტორის მოთხოვნებია, რიცხვები კი — მისი გაზომვები ძრავის აშენებისას. ნომერი 0016 ძრავის სხვა გადაწყვეტილებისთვისაა დაკავებული და ნაკრებში არ შედის. 0001–0099 ძრავს ეკუთვნის — მისი მომავალი ADR-ები ამ შუალედში დაიწერება, რომ ნაკრების განახლებისას შენი პროექტის ADR-ს ნომრით არ დაემთხვეს. პროექტის საკუთარი გადაწყვეტილებები (სტეკი, მონაცემები, ჰოსტინგი) ამიტომ ADR-0100-დან იწყება, `scope`-ის გარეშე — სწორედ მათი დამტკიცება გადაიყვანს პროექტს მე-3 ეტაპიდან (არქიტექტურა) მე-4-ზე.

სტატუსის ცხრილი ხელით ახლდება `/adr`-ით; ზუსტი მდგომარეობა ყოველთვის — `bash .claude/hooks/py.sh tools/context_graph.py pending` და ფაილის frontmatter.
