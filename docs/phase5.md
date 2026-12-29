# Phase 5 dry run

Run `node scripts/tag-audit.mjs` with the project's NOTION_TOKEN and
NOTION_DATA_SOURCE_ID, then `node scripts/tag-preview.mjs` offline.
Both commands reject execute. No write client operations are implemented.
Keep private-phase5 outside version control and deployment uploads. Check the
snapshot date before use. A failed run may leave previous files in place.

The audit checks the parent database, lists source options and reads all
accessible pages without the gallery publication filter. An API scan is
not an atomic snapshot and cannot establish visibility of inaccessible pages.
The inventory counts first, second and later appearances separately.
The preview follows the documented legacy order. A single four-digit leading
year is eligible. A theme must recur at least twice exclusively in position two.
General tags must appear exclusively after position two. Conflicting roles,
unresolved values, missing titles or legacy data, duplicate normalized titles
and existing target properties require review. Review counts overlap.
High confidence describes consistency with this convention only.
The preview compares the multiset of assignments plus unresolved values
to the original for each page. Never apply partial proposals automatically.

The gallery API accepts year, theme (legacy alias category) and tag together.
Only exact facet matches qualify. The Notion membership filter narrows candidates
before server checks. Search q compares complete labels case-insensitively and
retains free-text matching for title and intros. During transition each empty
destination falls back to its legacy slot, so deliberate clearing requires
retiring the fallback after migration. The UI retains its existing theme tabs.

Before any future execution obtain explicit owner approval, refresh the audit,
compare by page ID and recheck schema, edits and classifications. Retain แท็ก.
