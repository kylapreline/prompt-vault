import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { classify } from "./positional-taxonomy.mjs";
import { taxonomy, matchesFilters } from "../app/lib/taxonomy.ts";

export const types = { Year: "select", Theme: "select", Tags: "multi_select" };
export const schemaPatch = Object.fromEntries(Object.entries(types)
  .map(([key, type]) => [key, { [type]: { options: [] } }]));
export const empty = { Year: { select: null }, Theme: { select: null }, Tags: { multi_select: [] } };

export function makePlan(audit, preview) {
  assert.equal(audit.schema["แท็ก"].type, "multi_select");
  for (const key in types) assert.ok(!(key in audit.schema), "Expected pre-migration snapshot");
  const expected = new Map(preview.map(r => [r.id, r]));
  assert.equal(expected.size, preview.length);
  const options = { Year: new Set(), Theme: new Set(), Tags: new Set() };
  const rows = audit.rows.map(row => {
    const p = classify(row);
    assert.deepEqual(p, expected.get(row.id), "Phase 5E mismatch on " + row.id);
    expected.delete(row.id);
    for (const key in types) assert.ok(!(key in row));
    const { id, title, original, notes, manualReviewRequired: hold } = p;
    assert.deepEqual(original, row.legacy.multi_select.map(v => v.name));
    const payload = hold ? null : {
      Year: { select: { name: p.proposedYear } },
      Theme: { select: { name: p.proposedTheme } },
      Tags: { multi_select: p.proposedTags.map(name => ({ name })) },
    };
    const before = { "แท็ก": original, Year: null, Theme: null, Tags: null };
    const after = hold ? { ...before, Tags: [] } : {
      "แท็ก": original, Year: p.proposedYear, Theme: p.proposedTheme, Tags: p.proposedTags,
    };
    const props = Object.fromEntries(Object.entries(payload ?? empty)
      .map(([key, value]) => [key, { type: types[key], ...value }]));
    const runtime = taxonomy({"แท็ก":row.legacy, ...props});
    assert.deepEqual(runtime, taxonomy({"แท็ก":row.legacy}), "Runtime mismatch on " + id);
    if (!hold) {
      assert.deepEqual([after.Year, after.Theme, ...after.Tags], original);
      assert.deepEqual(taxonomy(props), runtime);
      const filters = { year:after.Year, theme:after.Theme };
      assert.ok(matchesFilters(runtime, filters));
      for (const tag of after.Tags) assert.ok(matchesFilters(runtime, {...filters, tag}));
      options.Year.add(after.Year);
      options.Theme.add(after.Theme);
      after.Tags.forEach(t => options.Tags.add(t));
    }
    return { id, title, action: hold ? "HOLD" : "COPY", notes, before, after, payload };
  });
  assert.equal(expected.size, 0);
  for (const values of Object.values(options)) {
    assert.equal(new Set([...values].map(v => v.trim().toLowerCase())).size, values.size);
    for (const v of values) assert.ok(v === v.trim() && !v.includes(",") && v.length <= 100);
  }
  const copy = rows.filter(r => r.payload);
  const hold = rows.filter(r => !r.payload);
  const count = list => list.reduce((n,r) => n + r.before["แท็ก"].length, 0);
  const pilot = copy.find(r => r.after.Tags.some(t => /^\d{4}$/.test(t))) ?? copy[0];
  const summary = { database:audit.database, source:audit.source, version:audit.version,
    scanned:audit.date, batches:audit.batches, records:rows.length, eligible:copy.length,
    held:hold.length, original:count(rows), copied:count(copy), legacyOnly:count(hold),
    Year:copy.length, Theme:copy.length, Tags:count(copy)-2*copy.length,
    distinct:Object.fromEntries(Object.entries(options).map(([k,v])=>[k,v.size])),
    pilot:pilot?.id };
  const digest = createHash("sha256").update(JSON.stringify({summary, schemaPatch, rows})).digest("hex");
  return {summary, digest, schemaPatch, rows};
}

export function checkPage(page, row, source, expected) {
  assert.ok(page.id === row.id && page.parent?.data_source_id === source &&
    !page.archived && !page.in_trash && !page.is_archived, "Page unavailable " + row.id);
  const p = page.properties;
  assert.equal(p["ชื่อ"].title.map(t => t.plain_text).join(""), row.title);
  assert.deepEqual(p["แท็ก"].multi_select.map(v=>v.name), row.before["แท็ก"]);
  if (!expected) {
    for (const key in types) assert.ok(!(key in p));
    return;
  }
  for (const key in types) assert.equal(p[key]?.type, types[key]);
  for (const key of ["Year","Theme"]) {
    const value = p[key].select;
    assert.deepEqual(value === null ? null : {name:value.name}, expected[key].select);
  }
  assert.deepEqual(p.Tags.multi_select.map(v=>({name:v.name})), expected.Tags.multi_select);
}
