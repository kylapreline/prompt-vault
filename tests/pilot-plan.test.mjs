import test from "node:test";
import assert from "node:assert/strict";
import { preparePilot } from "../scripts/pilot-plan.mjs";
import { empty, types } from "../scripts/migration-plan.mjs";

function fixture(tags = ["Fashion", "2025"]) {
  const raw = ["2026","Weekly",...tags];
  const row = {id:"one",title:"",before:{"แท็ก":raw},payload:{
    Year:{select:{name:"2026"}},Theme:{select:{name:"Weekly"}},
    Tags:{multi_select:tags.map(name=>({name}))},
  }};
  const schema = {"แท็ก":{id:"legacy",type:"multi_select"}};
  const page = {id:"one",parent:{data_source_id:"s"},properties:{
    "ชื่อ":{title:[]}, "แท็ก":{...schema["แท็ก"],multi_select:raw.map(name=>({name}))},
  }};
  for (const [key,type] of Object.entries(types)) {
    schema[key] = {id:key,type,options:[...new Set(raw)].map(name=>({id:key+name,name}))};
    page.properties[key] = {id:key,type,...empty[key]};
  }
  return {page,row,schema,run:recover=>preparePilot(row,"s",schema,page,recover)};
}

test("ID-only pilot preserves positions and blocks missing options",()=>{
  const {run,schema}=fixture();
  assert.deepEqual(run().forward.Tags.multi_select,[{id:"TagsFashion"},{id:"Tags2025"}]);
  schema.Year.options=[];
  assert.equal(run().forward,null);
  assert.equal(run().missing.length,1);
});

test("preserve duplicate proposals but never silently collapse them",()=>{
  const {run}=fixture(["A","A"]);
  assert.deepEqual(run().proposed.tags,["A","A"]);
  assert.equal(run().forward,null);
});

test("reject schema or source drift",()=>{
  const {run,schema,page}=fixture();
  schema.Tags.type="select";
  assert.throws(()=>run());
  schema.Tags.type="multi_select";
  page.properties["แท็ก"].multi_select.reverse();
  assert.throws(()=>run());
});

test("recovery only proposes clearing exact matches and rejects partial or reordered data",()=>{
  const {run,row,page}=fixture();
  assert.equal(run(true).rollback,null);
  Object.assign(page.properties.Year,row.payload.Year);
  assert.throws(()=>run(true));
  for (const k of ["Tags","Theme"]) Object.assign(page.properties[k],structuredClone(row.payload[k]));
  assert.throws(()=>run());
  assert.deepEqual(run(true).rollback,empty);
  page.properties.Tags.multi_select.reverse();
  assert.throws(()=>run(true));
});
