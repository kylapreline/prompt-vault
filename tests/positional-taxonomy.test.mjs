import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../scripts/positional-taxonomy.mjs";

function row(...names) {
  return { id: "page", title: "", legacy: {
    type: "multi_select", multi_select: names.map(name => ({ name })),
  } };
}

test("campaign year ignores 2027 publication and theme needs no title or intro", () => {
  const result = classify({ ...row("2026", "Only once"), "Published Date": "2027-01-01" });
  assert.equal(result.proposedYear, "2026");
  assert.equal(result.proposedTheme, "Only once");
  assert.equal(result.manualReviewRequired, false);
});

test("roles are local and every trailing option survives in order", () => {
  for (const values of [["2026", "Art", "Travel", "2025", "ไทย"], ["2027", "Travel", "Art"]]) {
    const r = classify(row(...values));
    assert.equal(r.manualReviewRequired, false);
    assert.deepEqual([r.proposedYear, r.proposedTheme, ...r.proposedTags], values);
  }
});

test("missing values and malformed slots never shift or invent labels", () => {
  assert.deepEqual(classify(row()).notes, ["Missing first value", "Missing second value"]);
  assert.deepEqual(classify(row("2026")).notes, ["Missing second value"]);
  const r = classify(row(null, "Series", "Cat"));
  assert.equal(r.proposedYear, null);
  assert.equal(r.proposedTheme, "Series");
  assert.deepEqual(r.proposedTags, ["Cat"]);
  assert.equal(r.unresolved[0].position, 1);
  assert.equal(r.unresolved[0].id, "page");
  assert.ok(classify({}).manualReviewRequired);
  assert.ok(classify(row("2026", null, "Art")).manualReviewRequired);
});

test("flag unusual first values and duplicates without swapping or deduplicating", () => {
  const r = classify(row("Art", "2026", "A", "A"));
  assert.equal(r.proposedYear, "Art");
  assert.equal(r.proposedTheme, "2026");
  assert.deepEqual(r.proposedTags, ["A", "A"]);
  assert.deepEqual(r.notes, ["Duplicate option at position 4", "First value outside YYYY format"]);
});
