// Only the ordered legacy options determine roles. Keep invalid slots in place.
export function classify({ id, title, legacy }) {
  const notes = [];
  const unresolved = [];
  const raw = Array.isArray(legacy?.multi_select) ? legacy.multi_select : [];
  if (legacy?.type !== "multi_select" || !Array.isArray(legacy.multi_select))
    notes.push("Malformed legacy property");

  const seen = new Set();
  const original = raw.map((option, index) => {
    const name = option?.name;
    if (typeof name !== "string" || !name.trim()) {
      notes.push("Malformed option at position " + (index + 1));
      unresolved.push({ id, position: index + 1, option });
      return null;
    }
    if (seen.has(name)) notes.push("Duplicate option at position " + (index + 1));
    seen.add(name);
    return name;
  });
  const [proposedYear = null, proposedTheme = null, ...proposedTags] = original;
  if (!proposedYear) notes.push("Missing first value");
  else if (!/^\d{4}$/.test(proposedYear)) notes.push("First value outside YYYY format");
  if (!proposedTheme) notes.push("Missing second value");

  return { id, title, original, proposedYear, proposedTheme, proposedTags,
    unresolved, notes, manualReviewRequired: notes.length > 0 };
}
