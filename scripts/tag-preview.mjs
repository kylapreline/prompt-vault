import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { classify } from "./positional-taxonomy.mjs";

if (process.argv.length > 3 || (process.argv[2] ?? "preview") !== "preview")
  throw Error("Only offline preview is supported");

const dir = "private-phase5/phase5e";
const { rows, schema, ...snapshot } = JSON.parse(readFileSync(dir + "/audit.json", "utf8"));
assert.equal(schema["แท็ก"].type, "multi_select");
const ids = new Set();
const inventory = new Map();
const totals = { original: 0, Year: 0, Theme: 0, Tags: 0, unresolved: 0 };
const reasons = {};
const preview = rows.map(row => {
  assert.ok(row.id && !ids.has(row.id), "Missing or duplicate page ID");
  ids.add(row.id);
  const result = classify(row);
  const raw = row.legacy?.multi_select;
  const source = Array.isArray(raw) ? raw : [];
  const slots = [result.proposedYear, result.proposedTheme, ...result.proposedTags];
  assert.equal(result.proposedTags.length, Math.max(0, source.length - 2));
  totals.original += source.length;
  source.forEach((option, index) => {
    const name = slots[index];
    if (name === null) {
      assert.ok(result.unresolved.some(u => u.position === index + 1 && u.option === option));
      totals.unresolved++;
      return;
    }
    assert.equal(name, option.name, "Changed value or position on " + row.id);
    const role = index === 0 ? "Year" : index === 1 ? "Theme" : "Tags";
    const counts = inventory.get(name) ?? { name, Year: 0, Theme: 0, Tags: 0 };
    counts[role]++;
    inventory.set(name, counts);
    totals[role]++;
  });
  for (const note of result.notes) reasons[note] = (reasons[note] ?? 0) + 1;
  return result;
});
const review = preview.filter(r => r.manualReviewRequired);
const unresolved = preview.flatMap(r => r.unresolved);
assert.equal(totals.unresolved, unresolved.length);
assert.equal(totals.original, totals.Year + totals.Theme + totals.Tags + unresolved.length);
const summary = { ...snapshot, total: rows.length, eligible: rows.length - review.length,
  review: review.length, totals, reasons, distinctLabels: inventory.size };
for (const [name, data] of Object.entries({
  preview, review, unresolved, inventory: [...inventory.values()], summary,
})) {
  writeFileSync(dir + "/" + name + ".json", JSON.stringify(data, null, 2), { mode: 0o600 });
}
console.log(summary);
