import { Client } from "@notionhq/client";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { makePlan, types, checkPage, empty } from "./migration-plan.mjs";

const dir = "private-phase5/phase5i";
const read = path => JSON.parse(readFileSync(path,"utf8"));
const audit = read(dir + "/current.json");
const plan = makePlan(audit, read("private-phase5/phase5e/preview.json"));
const { summary, digest, rows, schemaPatch } = plan;
const { source:data_source_id, database:database_id, pilot } = summary;
assert.deepEqual([summary.records,summary.eligible,summary.held,summary.original,summary.copied],
  [1019,932,87,6097,6094], "Re-review changed scope");
const [mode = "dry-run", confirmation, ...extra] = process.argv.slice(2);
const journal = dir + "/" + digest + ".jsonl";
const lock = dir + "/migration.lock";
const save = (name, value) => writeFileSync(dir + "/" + name + ".json",
  JSON.stringify(value,null,2), {mode:0o600});

if (mode === "dry-run" && !confirmation && !extra.length) {
  save("plan", plan);
  save("comparison", rows.map(({id,title,action,notes,before,after}) =>
    ({id,title,action,notes,before,after})));
  save("manual-review", rows.filter(r=>!r.payload));
  console.log({summary,digest,writes:0});
} else {
  const write = ["schema","pilot","apply","rollback","reconcile"].includes(mode);
  if (extra.length || !(write || mode === "verify") ||
      confirmation !== digest || (write && process.env.KYLA_APPROVAL !== mode + "-" + digest))
    throw Error("Blocked: expected approved operation and exact dry-run digest");
  assert.deepEqual(read(dir + "/plan.json"), plan, "Dry-run plan changed");
  assert.equal(process.env.NOTION_DATA_SOURCE_ID?.replaceAll("-",""), data_source_id.replaceAll("-",""));
  assert.ok(process.env.NOTION_TOKEN);
  writeFileSync(lock, String(process.pid), {flag:"wx",mode:0o600});
  try {
    await run();
  } catch (error) {
    appendFileSync(journal, JSON.stringify({time:new Date(),mode,event:"stopped",
      error:error.code ?? error.name,status:error.status,retryAfter:error.headers?.get?.("retry-after")})+"\n",
      {mode:0o600,flush:true});
    console.error("Stopped. Inspect private journal before retrying.", error.code ?? error.name);
    process.exitCode = 1;
  } finally {
    unlinkSync(lock);
  }
}

async function run() {
  const client = new Client({auth:process.env.NOTION_TOKEN, notionVersion:summary.version,
    timeoutMs:20000, retry:false, logger:()=>{}});
  const call = async fn => { await delay(400); return fn(); };
  const log = (event, data={}) => appendFileSync(journal,
    JSON.stringify({time:new Date(),mode,event,...data})+"\n",{mode:0o600,flush:true});
  const history = existsSync(journal)
    ? readFileSync(journal,"utf8").trim().split("\n").map(line=>JSON.parse(line)) : [];
  const db = await call(()=>client.databases.retrieve({database_id}));
  assert.ok(db.data_sources.some(s=>s.id===data_source_id));
  const schema = async () => {
    const s = await call(()=>client.dataSources.retrieve({data_source_id}));
    assert.equal(s.parent.database_id,database_id);
    assert.equal(s.properties["แท็ก"].id,audit.rows[0].legacy.id);
    assert.equal(s.properties["แท็ก"].type,"multi_select");
    return s.properties;
  };
  const props = await schema();
  const checkSchema = p => Object.fromEntries(Object.entries(types).map(([key,type])=>{
    assert.equal(p[key]?.type,type);
    assert.ok(p[key].id);
    return [key,p[key].id];
  }));
  const schemaEvent = history.find(e=>e.event==="schema-verified");
  if (mode==="schema") {
    assert.ok(history.every(e=>e.event==="stopped"));
    for (const name of Object.keys(props))
      assert.ok(!Object.keys(types).some(k=>k.toLowerCase()===name.trim().toLowerCase()));
  } else {
    assert.deepEqual(checkSchema(props),schemaEvent?.ids);
  }
  const done = new Set();
  const pending = new Set();
  for (const e of history) {
    if (e.event==="intent") pending.add(e.id);
    if (e.event==="reconciled") {
      pending.delete(e.id);
      if (e.populated) done.add(e.id);
      else done.delete(e.id);
    }
    if (e.event==="verified") {
      pending.delete(e.id);
      if (e.mode==="rollback") done.delete(e.id);
      else done.add(e.id);
    }
  }
  // Explicitly approved journal recovery performs GET only on Notion.
  if (mode === "reconcile") {
    assert.equal(pending.size,1);
    const [id] = pending;
    const row = rows.find(r=>r.id===id);
    assert.ok(row?.payload);
    const page = await call(()=>client.pages.retrieve({page_id:id}));
    const populated = page.properties.Year?.select !== null;
    checkPage(page,row,data_source_id,populated ? row.payload : empty);
    log("reconciled",{id,populated});
    return;
  }
  assert.equal(pending.size,0,"Uncertain write, reconcile journal first");
  if (mode==="pilot") assert.equal(done.size,0);
  if (mode==="apply") assert.ok(done.has(pilot));
  if (mode==="verify") assert.equal(done.size,summary.eligible);
  const scan = async () => {
    const remaining = new Map(rows.map(r=>[r.id,r]));
    let start_cursor;
    do {
      const b = await call(()=>client.dataSources.query({data_source_id,start_cursor,page_size:100}));
      assert.ok(typeof b.has_more==="boolean" && b.request_status?.type!=="incomplete");
      for (const page of b.results) {
        const row = remaining.get(page.id);
        assert.ok(row);
        checkPage(page,row,data_source_id,mode==="schema" ? null : done.has(row.id) ? row.payload : empty);
        remaining.delete(page.id);
      }
      if (!b.has_more) break;
      assert.ok(b.next_cursor && b.results.length);
      start_cursor=b.next_cursor;
    } while (true);
    assert.equal(remaining.size,0);
  };
  await scan();
  if (mode==="schema") {
    log("schema-intent");
    await call(()=>client.dataSources.update({ data_source_id, properties:schemaPatch }));
    log("schema-verified",{ids:checkSchema(await schema())});
    return;
  }
  if (mode==="verify") return console.log("Verified",rows.length);
  const rollback = mode==="rollback";
  const targets = rows.filter(r=>r.payload && (rollback ? done.has(r.id) :
    mode==="pilot" ? r.id===pilot : !done.has(r.id)));
  for (const row of targets) {
    const page_id=row.id;
    const fetchPage = () => call(()=>client.pages.retrieve({page_id}));
    const before = rollback ? row.payload : empty;
    const after = rollback ? empty : row.payload;
    checkPage(await fetchPage(),row,data_source_id,before);
    log("intent",{id:page_id,before,after});
    await call(()=>client.pages.update({page_id,properties:after}));
    checkPage(await fetchPage(),row,data_source_id,after);
    log("verified",{id:page_id});
    if (rollback) done.delete(page_id);
    else done.add(page_id);
  }
  await scan();
  log("scan-verified",{count:done.size});
  console.log("Verified",rows.length,"pages. Copied",done.size);
}
