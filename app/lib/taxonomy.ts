import { createHash } from "node:crypto";
import evidence from "./tag-evidence.json" with { type: "json" };

type Option = { id?: string; name?: unknown } | null;
const verifiedSlots: Record<string, (string | null)[]> = evidence;

type Property = {
  type?: string;
  select?: { name?: unknown } | null;
  multi_select?: unknown;
};

function label(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

function select(property?: Property | null) {
  return property?.type === "select" ? label(property.select?.name) : null;
}

function options(property?: Property | null): Option[] {
  return property?.type === "multi_select" && Array.isArray(property.multi_select)
    ? property.multi_select : [];
}

function names(items: Option[]): string[] {
  return items.flatMap(item => label(item?.name) ?? []);
}

export function multiSelect(property?: Property | null): string[] {
  return names(options(property));
}

function pageTags(pageId: string | undefined, current: Option[], legacy: Option[]) {
  const tags = names(current);
  if (!tags.length) return names(legacy.slice(2));
  if (!pageId || legacy.length <= 2) return tags;

  // Bind evidence to the page and every ordered legacy ID and exact label.
  // HOLD, unknown pages and edited snapshots retain the old source precedence.
  const slots = legacy.map(item => [item?.id, item?.name]);
  const key = createHash("sha256").update(JSON.stringify([pageId, slots])).digest("base64url");
  const proof = verifiedSlots[key];
  if (!proof) return tags;

  // Reserve each MATCHED occurrence by destination ID, even if Tags was reordered.
  const remaining = current.slice();
  for (const [index, id] of proof.entries()) {
    if (id === null) continue;
    const match = remaining.findIndex(item => item?.id === id && item.name === legacy[index + 2]?.name);
    if (match >= 0) remaining.splice(match, 1);
  }

  // Only NO_OPTION slots supplement Tags. A later explicit addition can cover
  // one identical display occurrence, without changing its migration status.
  for (const [index, id] of proof.entries()) {
    if (id !== null) continue;
    const value = label(legacy[index + 2]?.name);
    if (value === null) continue;
    const overlap = remaining.findIndex(item => item?.name === value);
    if (overlap >= 0) remaining.splice(overlap, 1);
    else tags.push(value);
  }
  return tags;
}

export function taxonomy(properties?: Record<string, Property | null | undefined> | null, pageId?: string) {
  const raw = options(properties?.["แท็ก"]);
  // Never shift later values into the year/theme slots after a malformed item.
  const year = select(properties?.Year) ?? label(raw[0]?.name);
  const theme = select(properties?.Theme) ?? label(raw[1]?.name);
  const tags = pageTags(pageId, options(properties?.Tags), raw);
  return { year, theme, category: theme, tags };
}

export type Filters = { year?: string | null; theme?: string | null; tag?: string | null };

export function matchesFilters(item: ReturnType<typeof taxonomy>, filters: Filters) {
  return (!filters.year || item.year === filters.year) &&
    (!filters.theme || item.theme === filters.theme) &&
    (!filters.tag || item.tags.includes(filters.tag));
}
