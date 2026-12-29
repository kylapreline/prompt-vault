// Standalone read-only scan. Never called by a public request.
import { Client, isFullBlock, isFullPage, iteratePaginatedAPI } from "@notionhq/client";
import { setTimeout as delay } from "node:timers/promises";
import { evaluatePublication } from "../app/lib/publishing.ts";

const text = parts => parts.map(part => part.plain_text).join("");

async function* blocks(notion, id, pauseMs) {
  const list = async args => {
    await delay(pauseMs);
    return notion.blocks.children.list(args);
  };
  for await (const block of iteratePaginatedAPI(list, { block_id: id })) {
    if (!isFullBlock(block)) throw new Error("Incomplete block response");
    if (block.in_trash || block.archived) continue;
    const { type } = block;
    const data = block[type];
    if (type === "code") yield { type, content: text(data.rich_text) };
    if (type === "image" || type === "video" || type === "embed") {
      const url = type === "embed" ? data.url : data[data.type]?.url;
      yield { type, content: "", [type === "image" ? "imageUrl" : "mediaUrl"]: url };
    }
    if (block.has_children && type !== "child_page" && type !== "child_database") {
      yield* blocks(notion, block.id, pauseMs);
    }
  }
}

export async function scan(notion, source, now, pauseMs = 350) {
  const pages = new Map();
  for await (const page of iteratePaginatedAPI(notion.dataSources.query, { data_source_id: source })) {
    if (!isFullPage(page) || pages.has(page.id)) throw new Error("Incomplete or duplicate page");
    const p = page.properties;
    const title = p["ชื่อ"], date = p["Published Date"], status = p.Status, formula = p["Is Published?"];
    if (title?.type !== "title" || date?.type !== "date" || status?.type !== "select" ||
        formula?.formula?.type !== "boolean") throw new Error("Unexpected Notion schema");
    pages.set(page.id, {
      id: page.id, title: text(title.title), publishedDate: date.date?.start ?? null,
      status: status.select?.name ?? null, isPublished: formula.formula.boolean,
      archived: page.archived || page.is_archived || page.in_trash,
    });
  }

  const results = [];
  const queue = pages.values();
  async function worker() {
    for (const page of queue) {
      const content = await Array.fromAsync(blocks(notion, page.id, pauseMs));
      results.push({ id: page.id, ...evaluatePublication({ ...page, content }, now) });
    }
  }
  await Promise.all([worker(), worker()]);
  const excluded = results.filter(r => r.current && !r.proposed);
  return {
    asOf: new Date(now).toISOString(), total: results.length,
    current: results.filter(r => r.current).length,
    retained: results.filter(r => r.current && r.proposed).length,
    excluded: excluded.length,
    onlyBlankStatus: excluded.filter(r => r.reasons.join() === "blank-status").length,
    results: results.sort((a, b) => a.id.localeCompare(b.id)),
  };
}

if (import.meta.main) {
  const { NOTION_TOKEN: auth, NOTION_DATA_SOURCE_ID: source } = process.env;
  if (!auth || !source) throw new Error("Notion credentials and data source required");
  try {
    const report = await scan(new Client({ auth }), source, Date.now());
    console.log(JSON.stringify(report, null, 2));
  } catch {
    console.error("Shadow audit incomplete. Check access, schema and API availability.");
    process.exitCode = 1;
  }
}
