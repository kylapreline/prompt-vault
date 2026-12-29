import { scan } from "../scripts/publishing-shadow.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePublication, publicationTime } from "../app/lib/publishing.ts";

const now = Date.parse("2026-12-28T17:00:00Z");
const code = { type: "code", content: "a prompt" };
const image = { type: "image", content: "", imageUrl: "https://example.org/main.jpg" };
const page = {
  id: "d5ac47de-60c1-4dd0-9dda-28e1fc9a60a6",
  title: "Night", publishedDate: "2026-12-29T00:00:00+07:00",
  status: "Published", isPublished: true, archived: false, content: [image, code],
};
const check = (changes, clock = now) => evaluatePublication({ ...page, ...changes }, clock);

for (const [name, changes, reason] of [
  ["invalid ID", { id: "unknown" }, "invalid-id"],
  ["empty title", { title: "  " }, "missing-title"],
  ["missing prompt", { content: [image] }, "missing-prompt"],
  ["empty code", { content: [image, { ...code, content: " \n " }] }, "missing-prompt"],
  ["caption is not a prompt", { content: [image, { type: "paragraph", content: "intro" }] }, "missing-prompt"],
  ["missing image", { content: [code] }, "missing-media"],
  ["empty image", { content: [code, { ...image, imageUrl: null }] }, "missing-media"],
  ["invalid image", { content: [code, { ...image, imageUrl: "javascript:void(0)" }] }, "missing-media"],
  ["proxy path", { content: [code, { ...image, imageUrl: "/api/prompt-image/test" }] }, "missing-media"],
  ["missing date", { publishedDate: null }, "invalid-date"],
  ["future Published despite formula", { publishedDate: "2026-12-30" }, "future"],
  ["blank status", { status: null }, "blank-status"],
  ["whitespace status", { status: "   " }, "blank-status"],
  ["archived page", { archived: true }, "archived"],
  ["formula veto", { isPublished: false }, "formula-not-true"],
  ...["Draft", "Hidden", "Archived", "Unknown"].map(status => [status, { status }, "blocked-status"]),
]) {
  test(name, () => {
    const result = check(changes);
    assert.equal(result.proposed, false);
    assert.deepEqual(result.reasons, [reason]);
  });
}

test("blank status remains visible only in the existing formula selection", () => {
  assert.deepEqual(check({ status: null }), { current: true, proposed: false, reasons: ["blank-status"] });
});

test("Scheduled checks the exact boundary even with a prematurely true formula", () => {
  const scheduled = { status: "Scheduled" };
  assert.equal(check(scheduled, now - 1).proposed, false);
  assert.equal(check(scheduled, now).proposed, true);
  assert.equal(check(scheduled, now + 1).proposed, true);
  assert.equal(check({ ...scheduled, isPublished: false }, now + 1).proposed, false);
});

test("Bangkok midnight and ISO instants agree", () => {
  for (const date of ["2026-12-29", page.publishedDate, "2026-12-28T17:00Z", "2026-12-28T12:00:00.000-05:00"]) {
    assert.equal(publicationTime(date), now);
  }
});

test("invalid, ambiguous and overflowing dates fail closed", () => {
  for (const publishedDate of ["", "bad", "2026-02-29", "2026-04-31T05:00Z", "2026-12-29T00:00",
    "2026-01-01T24:00Z", "2026-01-01T00:60Z", "2026-01-01T01:00+15:00"]) {
    assert.deepEqual(check({ publishedDate }).reasons, ["invalid-date"]);
  }
  assert.equal(check({}, NaN).proposed, false);
});

test("independent publication times on the same local day", () => {
  const clock = Date.parse("2026-12-29T02:00:00Z");
  const decisions = ["08:59", "09:00", "19:30"].map(time =>
    check({ publishedDate: "2026-12-29T" + time + "+07:00" }, clock).proposed);
  assert.deepEqual(decisions, [true, true, false]);
});

test("video or embed may supply media, but cannot supply the prompt", () => {
  for (const type of ["video", "embed"]) {
    const media = { type, content: "", mediaUrl: "https://example.org/media" };
    assert.equal(check({ content: [code, media] }).proposed, true);
    assert.deepEqual(check({ content: [media] }).reasons, ["missing-prompt"]);
  }
});


test("shadow scans all rows and nested block pages without leaking content", async () => {
  const notionPage = (n, status) => ({
    object: "page", url: "https://example.org", id: page.id.slice(0, -1) + n,
    properties: {
      "ชื่อ": { type: "title", title: [{ plain_text: "Private title" }] },
      "Published Date": { type: "date", date: { start: page.publishedDate } },
      Status: { type: "select", select: status ? { name: status } : null },
      "Is Published?": { type: "formula", formula: { type: "boolean", boolean: true } },
    },
  });
  const batch = (results, cursor = null) => ({ results, has_more: !!cursor, next_cursor: cursor });
  const api = {
    dataSources: {
      query: async ({ start_cursor }) => start_cursor
        ? batch([notionPage(2, null), notionPage(3, "Hidden")])
        : batch([notionPage(1, "Published")], "more"),
    },
    blocks: { children: { list: async ({ block_id, start_cursor }) => {
      if (block_id !== "column") {
        return batch([{ object: "block", type: "column", id: "column", has_children: true }]);
      }
      if (!start_cursor) {
        return batch([{ object: "block", type: "code", code: { rich_text: [{ plain_text: "secret" }] } }], "next");
      }
      return batch([{ object: "block", type: "video", video: {
        type: "file", file: { url: "https://example.org/signed" },
      } }]);
    } } },
  };
  const report = await scan(api, "source", now, 0);
  assert.equal(report.total, 3);
  assert.equal(report.current, 3);
  assert.equal(report.retained, 1);
  assert.equal(report.excluded, 2);
  assert.equal(report.onlyBlankStatus, 1);
  assert.deepEqual(report.results.map(r => r.reasons), [[], ["blank-status"], ["blocked-status"]]);
  assert.doesNotMatch(JSON.stringify(report), /Private title|secret|signed/);
  api.blocks.children.list = async () => { throw new Error("read failure"); };
  await assert.rejects(scan(api, "source", now, 0), /read failure/);
});

test("missing and malformed block structures fail closed", () => {
  for (const content of [null, [], [null], [{ type: "image" }, { type: "code" }]]) {
    assert.deepEqual(check({ content }).reasons, ["missing-prompt", "missing-media"]);
  }
});
