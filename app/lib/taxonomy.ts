type Property = {
  type?: string;
  select?: { name?: unknown } | null;
  multi_select?: unknown;
};

function label(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

function select(property?: Property) {
  return property?.type === "select" ? label(property.select?.name) : null;
}

export function multiSelect(property?: Property): string[] {
  if (property?.type !== "multi_select" || !Array.isArray(property.multi_select)) return [];
  return property.multi_select.flatMap(item => label(item?.name) ?? []);
}

export function taxonomy(properties: Record<string, Property | undefined>) {
  const legacy = properties["แท็ก"];
  // Never shift later values into the year/theme slots after a malformed item.
  const raw = legacy?.type === "multi_select" && Array.isArray(legacy.multi_select)
    ? legacy.multi_select : [];
  const first = label(raw[0]?.name);
  const second = label(raw[1]?.name);
  const isYear = (value: string | null) => /^\d{4}$/.test(value ?? "");
  const ordered = isYear(first);
  const year = select(properties.Year) ??
    (ordered && !raw.slice(1).some(item => isYear(label(item?.name))) ? first : null);
  const theme = select(properties.Theme) ?? (ordered && !isYear(second) ? second : null);
  const tags = multiSelect(properties.Tags);
  const fallback = ordered ? raw.slice(2).map(item => label(item?.name))
    .filter((s): s is string => !!s && !isYear(s)) : [];
  return { year, theme, category: theme, tags: [...new Set(tags.length ? tags : fallback)] };
}

export type Filters = { year?: string | null; theme?: string | null; tag?: string | null };

export function matchesFilters(item: ReturnType<typeof taxonomy>, filters: Filters) {
  return (!filters.year || item.year === filters.year) &&
    (!filters.theme || item.theme === filters.theme) &&
    (!filters.tag || item.tags.includes(filters.tag));
}
