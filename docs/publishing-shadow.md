# Phase 1 publishing review

Run locally with Node 24.22 or later and the project's existing server credentials
(`NOTION_TOKEN` and `NOTION_DATA_SOURCE_ID` in the environment).

```sh
npm test
umask 077
npm run --silent audit:publishing > /tmp/kyla-shadow.json
```

The audit reads the entire source and its nested content with two workers. Allow
several minutes and avoid running simultaneous audits against the same connection.
Check for a successful exit before reading the JSON. A failed read invalidates
the comparison. The output contains internal page IDs and reason codes. Keep
it private and outside Git.

## Reading the results

- `current` models gallery eligibility using the existing Notion formula. It
  excludes search terms, category filters, pagination and existing cache state.
- `retained` and `excluded` partition that selection under the proposed policy.
  `onlyBlankStatus` counts exclusions whose only failed check was blank status.
  It does not grant an exception or approve a migration.
- Each result includes all reasons. Counts by reason may overlap.
- `asOf` fixes one clock for every local comparison. Notion evaluates its formula
  when each batch is read. The scan is not a transaction.

The candidate policy requires a valid page ID, title, a nonempty code block,
and an HTTP(S) image, video or embed block. It excludes archived and trashed
pages. Only Published or Scheduled can qualify. Both require a true formula
and a publication instant no later than the audit clock. Date-only values mean
Bangkok midnight. Timed values require an explicit UTC offset or Z.
Media checks validate URL syntax only. An embed URL does not guarantee that
the current gallery or detail view can render it.

## Phase 2 compatibility

The strict audit above remains a migration comparison. Public routes use
`publicContent` instead. An unset Notion select retains formula-based visibility
when the ID, title and publication instant are valid and due. This also applies
to newly created rows left unset. There is no inferred historical allowlist.

Explicit Published and Scheduled rows use the server clock and require the
prompt and media checks. They can become eligible without a formula refresh.
Other statuses, missing status properties, archived and trashed pages fail
closed. Direct requests also require a matching data source.

Gallery, search, themes, details and both media endpoints check visibility on
new requests. Completed gallery and theme results are no longer cached. A
legacy image URL cache is consulted only after authorization. Previously
issued file URLs and previously cached responses may outlive a status change.
Before release, verify CDN invalidation, Notion API load and revocation on
Preview. An already open browser view needs a new request to reflect changes.
