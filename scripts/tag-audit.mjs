import { Client } from "@notionhq/client";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

if (process.argv.length > 3 || (process.argv[2] ?? "audit") !== "audit")
  throw Error("Only read-only audit is supported");
const data_source_id = process.env.NOTION_DATA_SOURCE_ID;
if (!process.env.NOTION_TOKEN || !data_source_id) throw Error("Missing Notion configuration");
const client = new Client({ auth: process.env.NOTION_TOKEN, timeoutMs: 20000 });
const source = await client.dataSources.retrieve({ data_source_id });
const database = await client.databases.retrieve({ database_id: source.parent.database_id });
if (!database.data_sources.some(s => s.id === source.id) ||
    source.properties["แท็ก"]?.type !== "multi_select") throw Error("Unexpected source/schema");
const schema = Object.fromEntries(Object.entries(source.properties).map(([key,p]) =>
  [key,{type:p.type, options:p[p.type]?.options?.map(o=>o.name)}]));
const rows = [];
const cursors = new Set();
let start_cursor;
do {
  await delay(400);
  const batch = await client.dataSources.query({data_source_id, start_cursor, page_size:100});
  if (typeof batch.has_more !== "boolean" || batch.request_status?.type === "incomplete")
    throw Error("Incomplete query");
  for (const page of batch.results) {
    if (!page.id || !page.properties || page.parent?.data_source_id !== source.id)
      throw Error("Partial or unexpected page");
    const p = page.properties;
    rows.push({id:page.id, title:p["ชื่อ"]?.title?.map(t=>t.plain_text).join("") ?? "",
      legacy:p["แท็ก"], Year:p.Year, Theme:p.Theme, Tags:p.Tags});
  }
  console.log("Read",rows.length);
  if (!batch.has_more) break;
  start_cursor = batch.next_cursor;
  if (!start_cursor || cursors.has(start_cursor)) throw Error("Invalid pagination");
  cursors.add(start_cursor);
} while (true);
const audit = {date:new Date(),version:Client.defaultNotionVersion,database:database.id,
  source:source.id,batches:cursors.size+1,schema,rows};
mkdirSync("private-phase5/phase5e",{recursive:true,mode:0o700});
writeFileSync("private-phase5/phase5e/audit.json",JSON.stringify(audit,null,2),{mode:0o600});
console.log(database.id,source.id,Object.keys(schema));
