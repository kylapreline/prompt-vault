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
  const year = select(properties.Year) ?? label(raw[0]?.name);
  const theme = select(properties.Theme) ?? label(raw[1]?.name);
  const explicitTags = multiSelect(properties.Tags);
  // Keep the existing Tags behavior. Legacy positions 3+ retain order and multiplicity.
  const tags = explicitTags.length
    ? [...new Set(explicitTags)]
    : raw.slice(2).flatMap(item => label(item?.name) ?? []);
  return { year, theme, category: theme, tags };
}

export type Filters = { year?: string | null; theme?: string | null; tag?: string | null };

export function matchesFilters(item: ReturnType<typeof taxonomy>, filters: Filters) {
  return (!filters.year || item.year === filters.year) &&
    (!filters.theme || item.theme === filters.theme) &&
    (!filters.tag || item.tags.includes(filters.tag));
}
