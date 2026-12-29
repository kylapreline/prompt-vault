// Server-side policy. Never infer media presence from the gallery proxy URL.
export type Publication = {
  id: string;
  title: string;
  publishedDate: string | null;
  status: string | null;
  isPublished: boolean;
  archived: boolean;
  content: readonly {
    type: string;
    content: string;
    imageUrl?: string | null;
    mediaUrl?: string | null;
  }[];
};

const bangkok = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok", timeZoneName: "longOffset",
});

// Notion date-only values mean local midnight. Timed values must carry an
// explicit offset. Never let Date.parse normalize impossible calendar dates.
export function publicationTime(value: string | null): number {
  if (!value || !/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00))?$/.test(value)) {
    return NaN;
  }
  const day = value.slice(0, 10);
  const midnight = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== day) return NaN;
  if (value.length > 10) return Date.parse(value);

  // Convert the UTC wall clock to Bangkok's offset for this calendar day.
  const zone = bangkok.formatToParts(midnight).find(part => part.type === "timeZoneName");
  const offset = zone?.value.replace(/^GMT/, "");
  return offset ? Date.parse(day + "T00:00:00" + offset) : NaN;
}

function validMedia(value?: string | null) {
  if (!value || !/^https?:\/\//i.test(value) || /\s/.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !!url.hostname && !url.username && !url.password;
}

export function validPageId(id: string) {
  return /^(?:[\da-f]{32}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i.test(id)
    && !/^0+$/.test(id.replaceAll("-", ""));
}

function metadataReasons(page: Omit<Publication, "content">, now: number) {
  const reasons: string[] = [];
  if (!validPageId(page.id)) reasons.push("invalid-id");
  if (!page.title?.trim()) reasons.push("missing-title");
  if (page.archived) reasons.push("archived");
  const at = publicationTime(page.publishedDate);
  if (!Number.isFinite(at) || !Number.isFinite(now)) reasons.push("invalid-date");
  else if (now < at) reasons.push("future");
  return reasons;
}

function contentReasons(page: Publication) {
  const reasons: string[] = [];
  const blocks = Array.isArray(page.content) ? page.content : [];
  if (!blocks.some(b => b?.type === "code" && typeof b.content === "string" && b.content.trim())) {
    reasons.push("missing-prompt");
  }
  if (!blocks.some(b => b && (
    (b.type === "image" && validMedia(b.imageUrl)) ||
    ((b.type === "video" || b.type === "embed") && validMedia(b.mediaUrl))
  ))) reasons.push("missing-media");

  return reasons;
}

// Only a genuinely unset Notion select is eligible for formula compatibility.
// Explicit publication uses the server clock even when now() has not refreshed.
export async function publicContent<T extends Publication["content"]>(
  page: Omit<Publication, "content">,
  now: number,
  load: () => Promise<T>,
): Promise<T | "legacy" | null> {
  if (metadataReasons(page, now).length) return null;
  if (page.status === null) return page.isPublished === true ? "legacy" : null;
  if (page.status !== "Published" && page.status !== "Scheduled") return null;
  const content = await load();
  return contentReasons({ ...page, content }).length ? null : content;
}

// Keep the original strict shadow comparison reproducible.
export function evaluatePublication(page: Publication, now: number) {
  const reasons = metadataReasons(page, now);
  if (page.isPublished !== true) reasons.push("formula-not-true");

  const status = page.status?.trim();
  if (!status) reasons.push("blank-status");
  else if (status !== "Published" && status !== "Scheduled") reasons.push("blocked-status");

  reasons.push(...contentReasons(page));
  return { current: page.isPublished === true, proposed: reasons.length === 0, reasons };
}
