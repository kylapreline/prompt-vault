// Phase 5C-2 is read-only, including recovery. No data source queries or PATCH.
import { Client } from "@notionhq/client";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { selectPilot, preparePilot } from "./pilot-plan.mjs";

const dir = "private-phase5/phase5i";
const read = file => JSON.parse(readFileSync(dir + "/" + file + ".json","utf8"));
const [mode = "dry-run", ...args] = process.argv.slice(2);
if (args.length || !["dry-run","snapshot","recover"].includes(mode))
  throw Error("Read-only pilot. Use dry-run, snapshot or recover.");

async function inspect() {
  const plan = read("plan");
  const row = selectPilot(plan);
  const {source, database, version} = plan.summary;
  if (mode === "snapshot") {
    const {schema, page} = read("pilot-read");
    // A names-only snapshot has no option IDs and cannot authorize a write.
    for (const field of Object.values(schema))
      field.options ??= field.names?.map(name => ({name})) ?? [];
    return preparePilot(row, source, schema, page);
  }
  assert.ok(process.env.NOTION_TOKEN);
  assert.equal(process.env.NOTION_DATA_SOURCE_ID?.replaceAll("-",""),source.replaceAll("-",""));
  const client = new Client({auth:process.env.NOTION_TOKEN, notionVersion:version,
    timeoutMs:20000, retry:false, logger:()=>{}});
  const ds = await client.dataSources.retrieve({data_source_id:source});
  assert.equal(ds.id,source);
  assert.equal(ds.parent.database_id,database);
  const schema = {};
  for (const key of ["แท็ก","Year","Theme","Tags"]) {
    const field = ds.properties[key];
    schema[key] = {id:field.id,type:field.type,options:field[field.type].options};
  }
  const page = await client.pages.retrieve({page_id:row.id});
  return preparePilot(row,source,schema,page,mode === "recover");
}

try {
  const result = await inspect();
  const file = dir + "/pilot-" + mode + "-" + Date.now() + ".json";
  writeFileSync(file,JSON.stringify(result,null,2),{flag:"wx",mode:0o600});
  console.log({file,state:result.state,values:result.before.length,missing:result.missing.length,
    duplicateTags:result.duplicateTags,blocked:result.blocked,writes:0});
  if (result.blocked) process.exitCode = 2;
} catch (error) {
  console.error("Pilot stopped. Inspect plan, schema and page before continuing.",error.code ?? error.name);
  process.exitCode = 1;
}
