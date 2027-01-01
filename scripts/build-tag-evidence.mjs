// Offline only. The app never reads the private migration ledger or page snapshots.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const snapshot = readFileSync(new URL("../private-phase5/command1-revised-tags/positions.json", import.meta.url));
assert.equal(createHash("sha256").update(snapshot).digest("hex"),
  "3dfcc2067f04a3fbd279bcbfdb3ee115039da95a123eca9c8c8754a3f03b7782");

const evidence = {};
for (const row of JSON.parse(snapshot)) {
  if (row.status !== "VERIFIED") continue;
  const slots = row.legacy.map(({ position, legacy_id, value }, index) => {
    assert.equal(position, index + 1);
    return [legacy_id, value];
  });
  const key = createHash("sha256").update(JSON.stringify([row.page_id, slots])).digest("base64url");
  assert.ok(!Object.hasOwn(evidence, key));
  let matched = 0;
  evidence[key] = row.legacy.slice(2).map(slot => {
    if (slot.state === "NO_OPTION" && slot.migrated === false) return null;
    assert.equal(slot.state, "MATCHED");
    assert.equal(slot.destination, "Tags");
    assert.equal(slot.tags_position, ++matched);
    assert.ok(slot.option_id);
    return slot.option_id;
  });
}
assert.equal(Object.keys(evidence).length, 379);
const lines = Object.entries(evidence).map(([key, ids]) => `  "${key}": ${JSON.stringify(ids)}`);
writeFileSync(new URL("../app/lib/tag-evidence.json", import.meta.url), "{\n" + lines.join(",\n") + "\n}\n");
