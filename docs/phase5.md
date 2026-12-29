# Phase 5E positional audit and migration preview

On 29 December 2026 at 10:02 UTC the read-only scan of Kyla Notion Web
at b111b92 plus the local Phase 5D filter patch retrieved 1,019 pages across
11 batches using API version 2025-09-03. The parent database and data source
matched. All rows matched the saved audit. The scan covers pages visible to
the integration and cannot guarantee an atomic snapshot.

## Reproduction

Run `node scripts/tag-audit.mjs` with NOTION_TOKEN and NOTION_DATA_SOURCE_ID
then `node scripts/tag-preview.mjs` offline after a successful scan. Both
commands reject execute. They replace only their own outputs under
`private-phase5/phase5e/`. Check timestamps and keep private reports out of
Git and deployment uploads. Previous Phase 5 and 5D snapshots remain separate.

## Classification and reconciliation

Each page uses its own ordered แท็ก multi-select. Copy the first value to
Year (campaign year), the second to Theme (weekly theme) and every remaining
value to Tags in order. Keep repeated labels across roles and pages, including
numeric tags. No title, intro, publication time or label frequency influences
classification. The inventory counts usage in each role independently.

Missing first or second slots, duplicate options in one page, malformed
properties or options and unusual first-slot formats require review. YYYY is
a format warning only. Preserve unexpected first values as proposed Year.
Never move a later value into an earlier empty slot. Unreadable options keep
their page ID, raw option and 1-based position in unresolved.json.

| Group | Pages | Year slots | Theme slots | Tag usages | Total usages |
| --- | ---: | ---: | ---: | ---: | ---: |
| Eligible | 932 | 932 | 932 | 4,230 | 6,094 |
| Review | 87 | 2 | 1 | 0 | 3 |
| All | 1,019 | 934 | 933 | 4,230 | 6,097 |

The eligible campaign years were 2025 (171), 2026 (732) and 2027 (29).
For each unique page ID, reconstruction matched the source sequence including
multiplicity. There were 1,862 distinct labels, zero duplicate values within
a page, zero additions, zero drops and zero unresolved usages. The unresolved
ID list is empty. Review status is independent of value preservation.

## Exceptions

The private review.json contains all 87 IDs, titles, source lists, proposed
fields and overlapping reasons. The following groups are disjoint.

- 85 empty arrays lack both first and second values.
- One single-option page lacks a second value and has a non-YYYY first value.
- One two-option page has a non-YYYY first value. Both positions remain intact.

## Difference from Phase 5D

Phase 5D required full Theme text in the title or intro. That additional test
accounted for all 773 pages flagged from the original 803 candidates. Its three
publication-year discrepancies were a subset. Those checks provided no evidence
against the positional rule and have been removed from preview decisions.
All 30 previously verified pages and all 773 now qualify. Of the 216 original
manual cases, 129 qualify and 87 remain. All 128 formerly unresolved usages
now have positions, including the three usages on held pages.

## Phase 5E validation

37 tests passed, including campaign year 2026 with publication in 2027,
cross-role labels, missing slots, malformed data, duplicates and ordered tags.
TypeScript and the local Webpack production build passed with the existing
uncommitted filter fix. ESLint found the same 19 errors and 3 warnings as
Phase 5D when excluding private artifacts. No deployment was made.

## Phase 5F runtime and Phase 5G validation

The gallery and detail mapper prefer populated Year, Theme and Tags fields
independently. Empty fields fall back to their legacy positions. Retire the
fallback before relying on an intentionally cleared field. Legacy tags keep
their order and duplicates, including both trailing 2025 values in the audit.
The gallery accepts year, theme (or category) and tag together. Notion filters
only query options present in each schema. Final exact comparisons enforce
the correct role even when labels occur in multiple positions.

All 46 tests and TypeScript passed. Runtime results matched all 1,019 saved
preview rows and reconstructed all 6,097 ordered values. These checks use the
Phase 5E snapshot. Preserve แท็ก, confirm exceptions with the owner and compare
a fresh scan by page ID before any separately approved write.

### ESLint baseline at b111b92

The same ESLint configuration and dependencies reported identical findings
on the archived commit and working tree, including file, line, column, rule,
severity and message. No new findings. The command still exits with status 1.

| Scope | File | Rule | Locations (line:column) |
| --- | --- | --- | --- |
| Modified file, unchanged helpers | `app/lib/notion.ts` | `@typescript-eslint/no-explicit-any` (16 errors) | 89:32, 95:17, 99:29, 105:17, 109:29, 114:36, 138:28, 150:30, 162:38, 178:30, 186:17, 191:10, 221:10, 451:27, 535:27, 587:9 |
| Unchanged | `app/about/page.tsx` | `react/no-unescaped-entities` (2 errors) | 187:13, 262:10 |
| Unchanged | `app/about/page.tsx` | `@next/next/no-html-link-for-pages` (1 error) | 248:7 |
| Unchanged | `app/components/PromptCard.tsx` | `@next/next/no-img-element` (1 warning) | 20:13 |
| Unchanged | `app/prompt/[id]/page.tsx` | `@next/next/no-img-element` (2 warnings) | 96:11, 326:23 |

Explicit any weakens static checks in existing helpers. None of those lines
changed in the schema filter patch. The remaining findings concern markup,
navigation and image optimization outside the taxonomy changes.

### Phase 5G pre-commit checks

The local production build (`npm run build -- --webpack`) passed and generated
all four static pages. Both working-tree and staged diff checks passed.
The Phase 5D filter patch matched the saved version. All 4,230 tag usages
matched the combined filters. Regression tests covered unknown options,
Publishing Guard visibility and the exact Asia/Bangkok scheduling boundary.
The publishing policy and media routes were unchanged from Phase 1.

The staged set contained only nine source, test and documentation files.
All 39 private audit files remained ignored. The tracked and staged file scan
found no configured secret values or common credential patterns. No Notion
write or production deployment was part of these checks.
