import "server-only";
import { taxonomy, matchesFilters, type Filters } from "./taxonomy";

import { Client, isFullPage, type QueryDataSourceParameters } from "@notionhq/client";

const notion = new Client({
  auth: process.env.NOTION_TOKEN,
});

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is not configured`);
  }

  return value;
}

const dataSourceId = requireEnv("NOTION_DATA_SOURCE_ID");

/* -----------------------------
   Types
----------------------------- */

export type PromptBlock = {
  id: string;
  type: string;
  content: string;
  imageUrl?: string | null;
  mediaUrl?: string | null;
};

export type ReferenceImage = {
  name: string;
  url: string | null;
};

export type Prompt = {
  id: string;
  title: string;
  introTh: string;
  introEn: string;
  publishedDate: string | null;
  status: string | null;
  isPublished: boolean;

  year: string | null;
  theme: string | null;
  category: string | null;
  tags: string[];

  generatedBy: string[];

  referenceImages: ReferenceImage[];

  mainImageUrl: string | null;
  imageUrl: string | null;

  hasVideo: boolean;
  videoUrl: string | null;

  recommendation: string;

  content: PromptBlock[];
};

export type PromptPage = {
  prompts: Prompt[];
  nextCursor: string | null;
  hasMore: boolean;
};

export type PromptPageOptions = Filters & {
  category?: string | null;
  cursor?: string | null;
  query?: string | null;
  pageSize?: number;
};

/* -----------------------------
   Property Helpers
----------------------------- */

function getRichText(property: any): string {
  if (!property || property.type !== "rich_text") {
    return "";
  }

  return property.rich_text
    .map((item: any) => item.plain_text || "")
    .join("");
}

function getTitle(property: any): string {
  if (!property || property.type !== "title") {
    return "";
  }

  return property.title
    .map((item: any) => item.plain_text || "")
    .join("");
}

function getMultiSelect(property: any): string[] {
  if (!property || property.type !== "multi_select") {
    return [];
  }

  return property.multi_select.map(
    (item: any) => item.name
  );
}

function getFiles(property: any): ReferenceImage[] {
  if (!property || property.type !== "files") {
    return [];
  }

  return property.files.map((file: any) => {
    let url: string | null = null;

    if (
      file.type === "file" &&
      file.file?.url
    ) {
      url = file.file.url;
    }

    if (
      file.type === "external" &&
      file.external?.url
    ) {
      url = file.external.url;
    }

    return {
      name: file.name || "",
      url,
    };
  });
}

function getDate(property: any): string | null {
  if (
    !property ||
    property.type !== "date" ||
    !property.date
  ) {
    return null;
  }

  return property.date.start;
}

function getSelect(property: any): string | null {
  if (
    !property ||
    property.type !== "select" ||
    !property.select
  ) {
    return null;
  }

  return property.select.name;
}

function getFormulaBoolean(property: any): boolean {
  if (!property || property.type !== "formula") {
    return false;
  }

  if (property.formula.type !== "boolean") {
    return false;
  }

  return property.formula.boolean;
}

/* -----------------------------
   Block Helpers
----------------------------- */

function getBlockText(block: any): string {
  const data = block[block.type];

  if (!data || !data.rich_text) {
    return "";
  }

  return data.rich_text
    .map((item: any) => item.plain_text || "")
    .join("");
}

function getBlockImageUrl(
  block: any
): string | null {
  if (block.type !== "image") {
    return null;
  }

  const image = block.image;

  if (!image) {
    return null;
  }

  if (
    image.type === "file" &&
    image.file?.url
  ) {
    return image.file.url;
  }

  if (
    image.type === "external" &&
    image.external?.url
  ) {
    return image.external.url;
  }

  return null;
}

function getBlockMediaUrl(
  block: any
): string | null {
  if (block.type === "video") {
    const video = block.video;

    if (!video) {
      return null;
    }

    if (
      video.type === "file" &&
      video.file?.url
    ) {
      return video.file.url;
    }

    if (
      video.type === "external" &&
      video.external?.url
    ) {
      return video.external.url;
    }
  }

  if (block.type === "embed") {
    return block.embed?.url ?? null;
  }

  return null;
}

/* -----------------------------
   Notion Request Queue
----------------------------- */

/*
 * ป้องกันไม่ให้หลาย request ยิง Notion API
 * พร้อมกันจนเกิด rate limit
 *
 * เราจะเว้นระยะเล็กน้อยระหว่าง request
 * ที่เข้าคิวจาก process เดียวกัน
 */

let notionQueue: Promise<void> = Promise.resolve();

let lastNotionRequestTime = 0;

const NOTION_REQUEST_DELAY = 350;

async function waitForNotionSlot(): Promise<void> {
  const previous = notionQueue;

  let release!: () => void;

  notionQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;

  const elapsed =
    Date.now() - lastNotionRequestTime;

  const waitTime =
    NOTION_REQUEST_DELAY - elapsed;

  if (waitTime > 0) {
    await new Promise((resolve) =>
      setTimeout(resolve, waitTime)
    );
  }

  lastNotionRequestTime = Date.now();

  release();
}

async function notionRequest<T>(
  request: () => Promise<T>
): Promise<T> {
  await waitForNotionSlot();

  try {
    return await request();
  } catch (error) {
    console.error(
      "Notion API request failed:",
      error
    );

    throw error;
  }
}

/* -----------------------------
   Main Image Cache
----------------------------- */

/*
 * Signed URL ของ Notion ไม่ควรเก็บไว้นานเกินไป
 *
 * ใช้ cache ประมาณ 50 นาที
 * เพื่อให้มี margin ก่อน URL หมดอายุ
 */

const IMAGE_CACHE_TTL =
  50 * 60 * 1000;

type ImageCacheEntry = {
  url: string;
  expiresAt: number;
};

const imageCache =
  new Map<string, ImageCacheEntry>();

/*
 * ป้องกัน request เดียวกันหลายตัว
 * ที่เข้ามาพร้อมกัน
 *
 * เช่นรูป page เดียวกันถูกเรียก 5 ครั้ง
 * จะใช้ Notion request เดียว
 */

const imageRequests =
  new Map<string, Promise<string | null>>();

/* -----------------------------
   Find Main Image
----------------------------- */

/**
 * หา Image Block แรกของ Prompt
 *
 * รองรับ:
 *
 * Page
 * └── Column List
 *     ├── Column
 *     │   └── Image
 *     └── Column
 *         └── Video / Embed
 *
 * จะหยุดทันทีเมื่อเจอ Image แรก
 */
export async function findFirstImage(
  blockId: string
): Promise<string | null> {
  /*
   * ตรวจ cache ก่อน
   */
  const cached =
    imageCache.get(blockId);

  if (
    cached &&
    cached.expiresAt > Date.now()
  ) {
    return cached.url;
  }

  /*
   * ถ้ามี request ที่กำลังทำอยู่
   * ใช้ Promise เดิมแทน
   */
  const existingRequest =
    imageRequests.get(blockId);

  if (existingRequest) {
    return existingRequest;
  }

  const request =
    findFirstImageUncached(blockId);

  imageRequests.set(
    blockId,
    request
  );

  try {
    const imageUrl =
      await request;

    if (imageUrl) {
      imageCache.set(blockId, {
        url: imageUrl,
        expiresAt:
          Date.now() +
          IMAGE_CACHE_TTL,
      });
    }

    return imageUrl;
  } finally {
    imageRequests.delete(blockId);
  }
}

/**
 * ค้นหา Image จาก Notion จริง ๆ
 *
 * ฟังก์ชันนี้จะถูกเรียกเฉพาะเมื่อ
 * cache ไม่มีหรือหมดอายุ
 */
async function findFirstImageUncached(
  blockId: string
): Promise<string | null> {
  let startCursor:
    | string
    | undefined = undefined;

  do {
    const response =
      await notionRequest(() =>
        notion.blocks.children.list({
          block_id: blockId,
          page_size: 100,

          ...(startCursor
            ? {
                start_cursor:
                  startCursor,
              }
            : {}),
        })
      );

    for (
      const block of
      response.results as any[]
    ) {
      /*
       * Image โดยตรง
       */
      const imageUrl =
        getBlockImageUrl(block);

      if (imageUrl) {
        return imageUrl;
      }

      /*
       * ค้นต่อเฉพาะ container
       */
      const shouldSearchChildren =
        block.type ===
          "column_list" ||
        block.type ===
          "column";

      if (
        shouldSearchChildren &&
        block.has_children
      ) {
        const childImageUrl =
          await findFirstImage(
            block.id
          );

        if (childImageUrl) {
          return childImageUrl;
        }
      }
    }

    startCursor =
      response.has_more
        ? response.next_cursor ??
          undefined
        : undefined;
  } while (startCursor);

  return null;
}

/* -----------------------------
   Full Page Content
----------------------------- */

/**
 * ดึง Blocks ทั้งหมดของ Prompt
 *
 * ใช้สำหรับหน้า Detail
 */
export async function getPromptContent(
  blockId: string
): Promise<PromptBlock[]> {
  const allBlocks: PromptBlock[] =
    [];

  let startCursor:
    | string
    | undefined = undefined;

  do {
    const response =
      await notionRequest(() =>
        notion.blocks.children.list({
          block_id: blockId,
          page_size: 100,

          ...(startCursor
            ? {
                start_cursor:
                  startCursor,
              }
            : {}),
        })
      );

    for (
      const block of
      response.results as any[]
    ) {
      allBlocks.push({
        id: block.id,
        type: block.type,
        content:
          getBlockText(block),
        imageUrl:
          getBlockImageUrl(
            block
          ),
        mediaUrl:
          getBlockMediaUrl(
            block
          ),
      });

      /*
       * ดึง nested blocks
       * เฉพาะเมื่อมีจริง
       */
      if (block.has_children) {
        const childBlocks =
          await getPromptContent(
            block.id
          );

        allBlocks.push(
          ...childBlocks
        );
      }
    }

    startCursor =
      response.has_more
        ? response.next_cursor ??
          undefined
        : undefined;
  } while (startCursor);

  return allBlocks;
}

/* -----------------------------
   Prompt Mapper
----------------------------- */

/**
 * แปลง Notion Page → Prompt
 */
function mapPageToPrompt(
  page: any,
  content: PromptBlock[] = []
): Prompt {
  const properties =
    page.properties;

  /*
   * ภาพหลักใช้ Image Proxy
   *
   * ไม่เก็บ Notion signed URL
   */
  const mainImageUrl =
    `/api/prompt-image/${page.id}`;

  return {
    id: page.id,

    title:
      getTitle(
        properties["ชื่อ"]
      ),

    introTh:
      getRichText(
        properties["Intro (TH)"]
      ),

    introEn:
      getRichText(
        properties["Intro (EN)"]
      ),

    publishedDate:
      getDate(
        properties[
          "Published Date"
        ]
      ),

    status:
      getSelect(
        properties["Status"]
      ),

    isPublished:
      getFormulaBoolean(
        properties[
          "Is Published?"
        ]
      ),

    ...taxonomy(properties, page.id),

    generatedBy:
      getMultiSelect(
        properties[
          "Generated by"
        ]
      ),

    referenceImages:
      getFiles(
        properties[
          "Files & media"
        ]
      ),

    mainImageUrl,

    imageUrl:
      mainImageUrl,

    hasVideo: false,

    videoUrl: null,

    recommendation:
      getRichText(
        properties["แนะนำ"]
      ),

    content,
  };
}

/* -----------------------------
   Prompt Vault
----------------------------- */

const GALLERY_PAGE_SIZE = 16;
const GALLERY_CACHE_TTL = 60 * 1000;
const THEME_CACHE_TTL = 10 * 60 * 1000;

const GALLERY_REQUEST_TIMEOUT_MS = 8_000;
const MAX_SEARCH_BATCHES = 20;

export class PromptSearchTimeoutError extends Error {
  constructor() {
    super("Prompt search timed out");
    this.name = "PromptSearchTimeoutError";
  }
}

export class InvalidPromptCursorError extends Error {}

function decodeSearchCursor(cursor: string | null | undefined): {
  startCursor?: string;
  offset: number;
} {
  if (!cursor?.startsWith("search:")) {
    return { startCursor: cursor || undefined, offset: 0 };
  }
  try {
    const value = JSON.parse(Buffer.from(cursor.slice(7), "base64url").toString());
    if (
      (value.startCursor !== undefined && typeof value.startCursor !== "string") ||
      !Number.isInteger(value.offset) || value.offset < 0 || value.offset >= 100
    ) throw new Error("Invalid cursor");
    return { startCursor: value.startCursor, offset: value.offset };
  } catch {
    throw new InvalidPromptCursorError("Invalid search cursor");
  }
}

type GalleryCacheEntry = {
  page: PromptPage;
  expiresAt: number;
};

const galleryCache = new Map<string, GalleryCacheEntry>();
const galleryRequests = new Map<string, Promise<PromptPage>>();

let themeCache: {
  themes: string[];
  expiresAt: number;
} | null = null;
let themeRequest: Promise<string[]> | null = null;

/**
 * โหลดรายชื่อ theme ของ prompt ที่เผยแพร่แล้วโดยไม่โหลด block content
 * และ cache ไว้นานกว่า gallery pages เพื่อลด Notion API calls.
 */
export async function getPromptThemes(): Promise<string[]> {
  if (themeCache && themeCache.expiresAt > Date.now()) {
    return themeCache.themes;
  }

  if (themeRequest) {
    return themeRequest;
  }

  themeRequest = queryPromptThemes();

  try {
    const themes = await themeRequest;

    themeCache = {
      themes,
      expiresAt: Date.now() + THEME_CACHE_TTL,
    };

    return themes;
  } finally {
    themeRequest = null;
  }
}

async function queryPromptThemes(): Promise<string[]> {
  const themeLatestPublished = new Map<string, string>();
  let startCursor: string | undefined;

  do {
    const response = await notionRequest(() =>
      notion.dataSources.query({
        data_source_id: dataSourceId,
        filter: {
          property: "Is Published?",
          formula: {
            checkbox: {
              equals: true,
            },
          },
        },
        sorts: [
          {
            property: "Published Date",
            direction: "descending",
          },
        ],
        page_size: 100,
        ...(startCursor
          ? {
              start_cursor: startCursor,
            }
          : {}),
      })
    );

    response.results.forEach((page) => {
      if (!isFullPage(page)) return;

      const category = taxonomy(page.properties).theme;

      if (!category) return;

      const publishedDate = getDate(
        page.properties["Published Date"]
      );

      if (!publishedDate) return;

      const currentLatest =
        themeLatestPublished.get(category);

      if (
        !currentLatest ||
        publishedDate > currentLatest
      ) {
        themeLatestPublished.set(
          category,
          publishedDate
        );
      }
    });

    startCursor = response.has_more
      ? response.next_cursor ?? undefined
      : undefined;
  } while (startCursor);

  return Array.from(themeLatestPublished.entries())
    .sort(([, dateA], [, dateB]) =>
      dateB.localeCompare(dateA)
    )
    .map(([theme]) => theme);
}

/**
 * ดึงข้อมูลสำหรับ Gallery เพียงหนึ่งหน้า
 *
 * Is Published? เป็น formula ใน Notion ซึ่งเป็น source of truth
 * สำหรับ status, Publish Date/Time และ timezone Asia/Bangkok
 * จึงไม่คำนวณเวลาเผยแพร่ซ้ำใน React
 */
export async function getPromptVaultPage({
  category, theme, year, tag,
  cursor,
  query,
  pageSize = GALLERY_PAGE_SIZE,
}: PromptPageOptions = {}): Promise<PromptPage> {
  const safePageSize = Math.min(
    GALLERY_PAGE_SIZE,
    Math.max(1, Math.floor(pageSize))
  );
  const normalizedQuery = query?.trim().toLowerCase() || "";
  const cacheKey = JSON.stringify([
    theme ?? category, year, tag,
    normalizedQuery,
    cursor ?? "",
    safePageSize,
  ]);
  const cached = galleryCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.page;
  }

  const existingRequest = galleryRequests.get(cacheKey);

  if (existingRequest) {
    return existingRequest;
  }

  const deadline = Date.now() + GALLERY_REQUEST_TIMEOUT_MS;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const request = Promise.race([
    queryPromptVaultPage({ theme: theme ?? category, year, tag }, cursor, normalizedQuery, safePageSize, deadline),
    new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new PromptSearchTimeoutError()), GALLERY_REQUEST_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timeout));

  galleryRequests.set(cacheKey, request);

  try {
    const page = await request;

    galleryCache.set(cacheKey, {
      page,
      expiresAt: Date.now() + GALLERY_CACHE_TTL,
    });

    return page;
  } finally {
    galleryRequests.delete(cacheKey);
  }
}

/** Short queries (1–3 characters) must start at a word boundary. */
function matchesPromptQuery(prompt: Prompt, query: string): boolean {
  if (prompt.year?.toLowerCase() === query) return true;
  const searchableText = [
    prompt.title,
    prompt.introTh,
    prompt.introEn,
    prompt.category ?? "",
    ...prompt.tags,
  ].map((text) => text.toLowerCase());

  if (Array.from(query).length > 3) {
    return searchableText.some((text) => text.includes(query));
  }

  // Unicode letters/marks keep Thai words intact; punctuation is a boundary.
  const wordCharacter = /[\p{L}\p{N}\p{M}_]/u;
  return searchableText.some((text) => {
    let index = text.indexOf(query);
    while (index !== -1) {
      const precedingCharacter = Array.from(text.slice(0, index)).pop();
      if (!precedingCharacter || !wordCharacter.test(precedingCharacter)) {
        return true;
      }
      index = text.indexOf(query, index + 1);
    }
    return false;
  });
}

async function queryPromptVaultPage(
  filters: Filters,
  cursor: string | null | undefined,
  query: string | null | undefined,
  pageSize: number,
  deadline: number
): Promise<PromptPage> {
  type DataSourceFilter = NonNullable<
    QueryDataSourceParameters["filter"]
  >;

  const publishedFilter = {
    property: "Is Published?",
    formula: {
      checkbox: {
        equals: true,
      },
    },
  } as const;

  const facet = filters.theme || filters.year || filters.tag;
  const scanning = Boolean(query || facet);
  // Narrow large scans with one necessary condition. Legacy membership alone
  // cannot identify a role, so matchesFilters still checks every field below.
  let filter: DataSourceFilter = publishedFilter;
  if (facet) {
    const property = filters.theme ? "Theme" : filters.year ? "Year" : "Tags";
    const schema = await notionRequest(() => new Client({
      auth: process.env.NOTION_TOKEN, timeoutMs: 4000, retry: false,
    }).dataSources.retrieve({ data_source_id: dataSourceId }));
    if ("properties" in schema) {
      // Notion rejects an unknown option even inside an OR. Check both
      // schemas separately during migration, before sending the query.
      const or = [];
      const legacy = schema.properties["แท็ก"];
      const target = schema.properties[property];
      if (legacy?.type === "multi_select" &&
          legacy.multi_select.options.some(option => option.name === facet))
        or.push({ property: "แท็ก", multi_select: { contains: facet } });
      if (property === "Tags" && target?.type === "multi_select" &&
          target.multi_select.options.some(option => option.name === facet))
        or.push({ property, multi_select: { contains: facet } });
      if (property !== "Tags" && target?.type === "select" &&
          target.select.options.some(option => option.name === facet))
        or.push({ property, select: { equals: facet } });
      if (!or.length) return { prompts: [], nextCursor: null, hasMore: false };
      filter = { and: [publishedFilter, { or }] };
    }
  }
  const prompts: Prompt[] = [];
  let { startCursor, offset } = scanning
    ? decodeSearchCursor(cursor)
    : { startCursor: cursor || undefined, offset: 0 };
  let batches = 0;
  const assertWithinBudget = () => {
    if (Date.now() >= deadline) throw new PromptSearchTimeoutError();
  };

  do {
    assertWithinBudget();
    if (++batches > MAX_SEARCH_BATCHES) throw new PromptSearchTimeoutError();
    const response = await notionRequest(() => {
      // The request queue also counts against the deadline. Never start
      // another Notion call after the caller has already timed out.
      assertWithinBudget();
      const galleryNotion = new Client({
        auth: process.env.NOTION_TOKEN,
        timeoutMs: Math.max(1, deadline - Date.now()),
        retry: false,
      });
      return galleryNotion.dataSources.query({
        data_source_id: dataSourceId,
        filter,
        sorts: [{ property: "Published Date", direction: "descending" }],
        page_size: scanning ? 100 : pageSize,
        ...(startCursor ? { start_cursor: startCursor } : {}),
      });
    });
    assertWithinBudget();

    for (let index = offset; index < response.results.length; index++) {
      const page = response.results[index];
      if (!("properties" in page)) continue;
      const prompt = mapPageToPrompt(page);
      if (!matchesFilters(prompt, filters)) continue;
      if (query && !matchesPromptQuery(prompt, query)) continue;

      if (prompts.length === pageSize) {
        // Resume at this unreturned match within the same Notion batch.
        const nextCursor = "search:" + Buffer.from(
          JSON.stringify({ startCursor, offset: index })
        ).toString("base64url");
        return { prompts, nextCursor, hasMore: true };
      }
      prompts.push(prompt);
    }

    startCursor = response.has_more
      ? response.next_cursor ?? undefined
      : undefined;
    offset = 0;

    if (!scanning) {
      return {
        prompts,
        nextCursor: startCursor ?? null,
        hasMore: Boolean(startCursor),
      };
    }
  } while (startCursor);

  return { prompts, nextCursor: null, hasMore: false };
}

export async function getPromptVault(): Promise<
  Prompt[]
> {
  const allResults: any[] =
    [];

  let startCursor:
    | string
    | undefined = undefined;

  do {
    const response =
      await notionRequest(() =>
        notion.dataSources.query({
          data_source_id:
            dataSourceId,

          filter: {
            property:
              "Is Published?",
            formula: {
              checkbox: {
                equals: true,
              },
            },
          },

          sorts: [
            {
              property:
                "Published Date",
              direction:
                "descending",
            },
          ],

          page_size: 100,

          ...(startCursor
            ? {
                start_cursor:
                  startCursor,
              }
            : {}),
        })
      );

    allResults.push(
      ...response.results
    );

    startCursor =
      response.has_more
        ? response.next_cursor ??
          undefined
        : undefined;
  } while (startCursor);

  /*
   * Gallery ไม่เรียก
   * getPromptContent()
   *
   * ดังนั้น query หนึ่งครั้ง
   * ไม่ตามด้วย request
   * ของทุก Block
   */
  return allResults.map(
    (page): Prompt =>
      mapPageToPrompt(page)
  );
}

/* -----------------------------
   Single Prompt
----------------------------- */

export async function getPromptById(
  pageId: string
): Promise<Prompt | null> {
  try {
    /*
     * ดึงข้อมูล Page ก่อน
     */
    const page =
      await notionRequest(() =>
        notion.pages.retrieve({
          page_id: pageId,
        })
      );

    /*
     * ดึง Content เฉพาะหน้า Detail
     *
     * Gallery จะไม่เรียกส่วนนี้
     */
    const content =
      await getPromptContent(
        pageId
      );

    return mapPageToPrompt(
      page,
      content
    );
  } catch (error) {
    console.error(
      "Failed to get prompt:",
      error
    );

    return null;
  }
}
