import { installPilotEvidence, pilotId, pilotProperties } from "./tag-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { publicContent } from "../app/lib/publishing.ts";

const id = "12345678-1234-4234-8234-123456789abc";
const source = "12345678-1234-4234-8234-123456789aaa";
const now = Date.parse("2026-12-28T17:00Z");
const metadata = {
  id, title: "Morning", status: null, isPublished: true,
  publishedDate: "2026-12-29", archived: false,
};
const blocks = [
  { type: "code", content: "prompt" },
  { type: "image", content: "", imageUrl: "https://example.org/image" },
];
const noRead = () => assert.fail("Unexpected block read");

test("legacy formula compatibility preserves even exceptional content", async () => {
  assert.equal(await publicContent(metadata, now, noRead), "legacy");
  for (const changes of [{ isPublished: false }, { archived: true }, { publishedDate: null },
    { publishedDate: "2026-02-30" }, { publishedDate: "2026-12-30" }]) {
    assert.equal(await publicContent({ ...metadata, ...changes }, now, noRead), null);
  }
});

test("blocked and malformed select values never fall back to legacy", async () => {
  for (const status of ["Draft", "Hidden", "Archived", "Other", "", " ", " Published", undefined]) {
    assert.equal(await publicContent({ ...metadata, status }, now, noRead), null);
  }
});

test("explicit statuses require complete content and use Bangkok time regardless of formula lag", async () => {
  for (const status of ["Scheduled", "Published"]) {
    const record = { ...metadata, status, isPublished: false };
    assert.equal(await publicContent({ ...record, isPublished: true }, now - 1, noRead), null);
    for (const time of [now, now + 1]) {
      assert.equal(await publicContent(record, time, async () => blocks), blocks);
      assert.equal(await publicContent(record, time, async () => blocks.slice(1)), null);
      assert.equal(await publicContent(record, time, async () => blocks.slice(0, 1)), null);
    }
  }
});

test("public routes recheck visibility, data source and cached images", async t => {
  // Resolve Next's server-only marker and extensionless imports outside its bundler.
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript,export{}" };
    if (specifier === "next/server") return next("next/server.js", context);
    return next((specifier.endsWith("/lib/notion") || specifier === "./publishing" || specifier === "./taxonomy") ? specifier + ".ts" : specifier, context);
  } });
  t.after(() => hooks.deregister());
  const previous = process.env.NOTION_DATA_SOURCE_ID;
  process.env.NOTION_DATA_SOURCE_ID = source;
  t.after(() => {
    if (previous === undefined) delete process.env.NOTION_DATA_SOURCE_ID;
    else process.env.NOTION_DATA_SOURCE_ID = previous;
  });
  t.mock.method(Date, "now", () => now);
  const page = {
    object: "page", url: "https://example.org/page", id,
    parent: { type: "data_source_id", data_source_id: source },
    properties: {
      "ชื่อ": { type: "title", title: [{ plain_text: "Morning" }] },
      Status: { type: "select", select: null },
      "Published Date": { type: "date", date: { start: "2026-12-29" } },
      "Is Published?": { type: "formula", formula: { type: "boolean", boolean: true } },
      "แท็ก": { type: "multi_select", multi_select: [{ name: "2026" }, { name: "Visible" }] },
      "Files & media": { type: "files", files: [{ type: "file", file: { url: "https://example.org/private" } }] },
    },
  };
  const hidden = structuredClone(page);
  hidden.id = id.replace(/c$/, "d");
  hidden.properties.Status.select = { name: "Hidden" };
  hidden.properties["แท็ก"].multi_select[1].name = "Secret";
  let reads = 0;
  let failure;
  let queries = 0;
  const batch = (results, next_cursor = null) => Response.json({ results, next_cursor, has_more: !!next_cursor });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.cache, "no-store");
    const path = new URL(url).pathname;
    if (path.includes("/data_sources/") && !path.endsWith("/query"))
      return Response.json({ properties: {
        "แท็ก": { type: "multi_select", multi_select: { options: page.properties["แท็ก"].multi_select } },
        Year: { type: "select", select: { options: [{ name: "2027" }] } },
        Theme: { type: "select", select: { options: [{ name: "New Theme" }] } },
        Tags: { type: "multi_select", multi_select: { options: [{ name: "Visible Artist" }, { name: "Cozy Vibes" }] } },
      } });
    if (path.includes("/pages/")) return Response.json(page);
    if (path.endsWith("/query")) {
      queries++;
      if (failure === "timeout") throw new DOMException("Timed out", "TimeoutError");
      if (failure) return Response.json({object:"error",code:failure===429?"rate_limited":"service_unavailable",message:"test"},{status:failure});
      const args = JSON.parse(init.body);
      return args.start_cursor ? batch([page]) : batch([hidden], "next");
    }
    reads++;
    if (path.endsWith("/children")) {
      return batch([{ type: "image", image: { type: "file", file: { url: "https://example.org/image" } } }]);
    }
    assert.equal(path, "/image");
    return new Response("image");
  });
  const { getPromptById, getPromptThemes, getPromptVaultPage } = await import("../app/lib/notion.ts");
  const { GET: image } = await import("../app/api/prompt-image/[pageId]/route.ts");
  const { GET: reference } = await import("../app/api/prompt-reference/[pageId]/[index]/route.ts");
  const { GET: gallery } = await import("../app/api/prompts/route.ts");
  const context = { params: Promise.resolve({ pageId: id, index: "0" }) };
  const request = new Request("https://example.org/api/prompts");
  assert.deepEqual(await getPromptThemes(), ["Visible"]);
  const response = await gallery(request);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const listing = await response.json();
  assert.deepEqual(listing.prompts.map(p => p.id), [id]);
  assert.doesNotMatch(JSON.stringify(listing), /private|Secret/);
  assert.equal((await getPromptVaultPage({ query: "Morning" })).prompts.length, 1);
  for (const handler of [image, reference]) {
    const allowed = await handler(request, context);
    assert.match(allowed.headers.get("cache-control"), /no-store/);
    assert.equal(allowed.status, handler === image ? 200 : 307);
  }
  const initialReads = reads;
  page.properties.Status.select = { name: "Hidden" };
  assert.equal(await getPromptById(id), null);
  assert.equal((await image(request, context)).status, 404);
  assert.equal((await reference(request, context)).status, 404);
  assert.deepEqual(await getPromptThemes(), []);
  assert.deepEqual((await getPromptVaultPage()).prompts, []);
  page.properties.Status.select = null;
  page.parent.data_source_id = id;
  assert.equal(await getPromptById(id), null);
  assert.equal(reads, initialReads);
  page.parent.data_source_id = source;
  page.properties.Tags = {type:"multi_select",multi_select:[{name:"Visible Artist"}]};
  const search = async params => (await gallery(new Request(request.url + "?" + params))).json();
  assert.equal((await search("theme=Visible&year=2026&tag=Visible+Artist")).prompts.length,1);
  const beforeUnknown = queries;
  assert.deepEqual((await search("theme=Visib")).prompts, []);
  assert.equal(queries, beforeUnknown);
  assert.equal((await search("tag=Visible+Artist")).prompts.length, 1);
  for (const params of ["category=Visible+Artist","tag=Visible","q=Visi","year=2025"])
    assert.deepEqual((await search(params)).prompts,[]);
  // Deliberately different from the legacy values to prove the new columns win.
  page.properties.Year = { type: "select", select: { name: "2027" } };
  page.properties.Theme = { type: "select", select: { name: "New Theme" } };
  assert.deepEqual(await getPromptThemes(), ["New Theme"]);
  for (const params of ["theme=New+Theme", "year=2027&category=New+Theme&tag=Visible+Artist"]) {
    const result = await search(params);
    assert.deepEqual(result.prompts.map(p => [p.year, p.category, p.tags]),
      [["2027", "New Theme", ["Visible Artist"]]]);
  }
  assert.deepEqual((await search("theme=Visible")).prompts, []);
  delete page.properties.Year;
  delete page.properties.Theme;
  delete page.properties.Tags;
  page.properties["แท็ก"].multi_select.push({ name: "Fashion" }, { name: "2025" });
  const combined = await search("year=2026&category=Visible&tag=2025");
  assert.deepEqual(combined.prompts.map(p => p.tags), [["Fashion", "2025"]]);
  assert.equal((await search("tag=2025")).prompts.length, 1);
  for (const params of ["year=2025", "tag=2026", "theme=Fashion"])
    assert.deepEqual((await search(params)).prompts, []);
  page.properties["แท็ก"].multi_select = [null, { name: "Visible" }, { name: "2025" }];
  const malformed = await search("");
  assert.equal(malformed.prompts[0].year, null);
  assert.deepEqual(malformed.prompts[0].tags, ["2025"]);
  // The tag archive is the gallery tag parameter. Exercise both schema branches.
  installPilotEvidence(t);
  page.id = pilotId;
  Object.assign(page.properties, pilotProperties());
  const post = await getPromptById(pilotId);
  assert.deepEqual(post.tags, ["Weekend Vibes", "Cozy Vibes", "Rainy Vibes", "Mindful Moments"]);
  for (const params of ["", "tag=Rainy+Vibes", "tag=Cozy+Vibes", "q=Mindful+Moments",
    "year=2026&theme=Simple+Days+Happy+Heart&tag=Rainy+Vibes"]) {
    assert.deepEqual((await search(params)).prompts.map(p => p.tags), [post.tags]);
  }
  assert.deepEqual((await search("tag=rainy+vibes")).prompts, []);
  t.mock.method(console, "error", () => {});
  for (failure of [429,503,"timeout"])
    assert.equal((await gallery(request)).status,502);

});
