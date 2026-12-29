import test from "node:test";
import assert from "node:assert/strict";
import { makePlan, checkPage, empty, types } from "../scripts/migration-plan.mjs";
import { classify } from "../scripts/positional-taxonomy.mjs";

const legacy = names => ({type:"multi_select", multi_select:names.map(name=>({name}))});
const rows = [["2026", "Travel", "2025", "Cat"], [], ["Art"], ["Art", "2026"]]
  .map((names, i) => ({id:String(i), title:"", legacy:legacy(names)}));
const audit = {schema:{"แท็ก":{type:"multi_select"}},rows};
const preview = rows.map(classify);

test("dry run retains held rows and sends only the three approved properties", () => {
  const plan = makePlan(audit, preview);
  assert.equal(plan.summary.copied, 4);
  assert.equal(plan.summary.legacyOnly, 3);
  assert.deepEqual(Object.keys(plan.rows[0].payload), ["Year","Theme","Tags"]);
  assert.deepEqual(plan.rows[0].payload.Tags.multi_select, [{name:"2025"},{name:"Cat"}]);
  for (const r of plan.rows.slice(1)) {
    assert.equal(r.payload, null);
    assert.deepEqual(r.before["แท็ก"],r.after["แท็ก"]);
  }
  assert.throws(()=>makePlan(audit,preview.slice(1)));
  assert.throws(()=>makePlan({...audit, schema:{...audit.schema,Year:{}}},preview));
  assert.throws(()=>makePlan({...audit,rows:rows.map(r=>({...r,title:"changed"}))},preview));
});

test("preflight and read-back reject overwritten targets, reordered tags and changed legacy", () => {
  const row = makePlan(audit,preview).rows[0];
  const page = values => ({
    id:row.id, parent:{data_source_id:"source"}, properties:{
      "ชื่อ":{title:[]}, "แท็ก":rows[0].legacy,
      ...Object.fromEntries(Object.entries(values).map(([key,v])=>[key,{type:types[key],...v}])),
    },
  });
  checkPage(page(empty),row,"source",empty);
  checkPage(page(row.payload),row,"source",row.payload);
  assert.throws(()=>checkPage(page(row.payload),row,"source",empty));
  assert.throws(()=>checkPage(page(empty),row,"other",empty));
  const reordered = structuredClone(row.payload);
  reordered.Tags.multi_select.reverse();
  assert.throws(()=>checkPage(page(reordered),row,"source",row.payload));
  const changed = page(empty);
  changed.properties["แท็ก"] = legacy(["2027"]);
  assert.throws(()=>checkPage(changed,row,"source",empty));
});
