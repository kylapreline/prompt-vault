import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { checkPage, empty, types } from "./migration-plan.mjs";
import { taxonomy, matchesFilters } from "../app/lib/taxonomy.ts";

export function selectPilot({summary, digest, schemaPatch, rows}) {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({summary, schemaPatch, rows})).digest("hex");
  assert.equal(fingerprint, digest, "Plan integrity check failed");
  const row = rows.find(r => r.id === summary.pilot);
  assert.ok(row?.id && row.action === "COPY" && row.payload);
  return row;
}

// Never create options by sending names. Repeated values stay in the
// positional proposal, but a set-like destination cannot guarantee repeats.
export function preparePilot(row, source, schema, page, recovery = false) {
  const p = page.properties;
  for (const [key, type] of Object.entries({ "แท็ก":"multi_select", ...types })) {
    assert.ok(schema[key]?.id && schema[key].type === type &&
      p[key]?.type === type && p[key].id === schema[key].id, "Schema mismatch: " + key);
  }
  const original = row.before["แท็ก"];
  const [year, theme, ...tags] = original;
  assert.ok(year && theme && original.every(s => typeof s === "string" && s.trim()));
  const expected = {
    Year: { select: { name:year } }, Theme: { select: { name:theme } },
    Tags: { multi_select: tags.map(name => ({name})) },
  };
  assert.deepEqual(row.payload, expected, "Positional mismatch");
  const populated = recovery && p.Year.select !== null;
  checkPage(page, row, source, populated ? expected : empty);

  const missing = [];
  function option(key, name) {
    const matches = schema[key].options.filter(o => o.name === name);
    if (matches.length !== 1 || !matches[0].id) {
      missing.push({key,name});
      return null;
    }
    return {id:matches[0].id};
  }
  const properties = {
    Year: {select:option("Year", year)},
    Theme: {select:option("Theme", theme)},
    Tags: {multi_select:tags.map(t => option("Tags", t))},
  };
  const duplicateTags = tags.length !== new Set(tags).size;
  if (!duplicateTags) {
    const projected = Object.fromEntries(Object.keys(types).map(key =>
      [key, {type:types[key], ...expected[key]}]));
    const runtime = taxonomy(projected);
    assert.deepEqual([runtime.year,runtime.theme,...runtime.tags],original);
    assert.ok(matchesFilters(runtime,{year,theme}));
    for (const tag of tags) assert.ok(matchesFilters(runtime,{year,theme,tag}));
  }
  const blocked = duplicateTags || missing.length > 0;
  return { pageId:row.id, before:original, proposed:{year,theme,tags}, missing, duplicateTags,
    state:populated ? "MATCHES_PROPOSAL" : "EMPTY",
    forward: blocked || recovery ? null : properties,
    rollback: blocked || !populated ? null : empty,
    blocked };
}
