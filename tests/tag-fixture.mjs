import { createHash } from "node:crypto";
import evidence from "../app/lib/tag-evidence.json" with { type: "json" };

// Synthetic page and options. Install only for the lifetime of this test.
export const pilotId = "12345678-1234-4234-8234-123456789abb";

function options(...pairs) {
  return { type: "multi_select", multi_select: pairs.map(([id, name]) => ({ id, name })) };
}

export function pilotProperties() {
  return {
    Year: { type: "select", select: { name: "2026" } },
    Theme: { type: "select", select: { name: "Simple Days Happy Heart" } },
    Tags: options(
      ["new-weekend", "Weekend Vibes"],
      ["new-cozy", "Cozy Vibes"],
    ),
    "แท็ก": options(
      ["legacy-year", "2026"],
      ["legacy-theme", "Simple Days Happy Heart"],
      ["legacy-weekend", "Weekend Vibes"],
      ["legacy-cozy", "Cozy Vibes"],
      ["legacy-rain", "Rainy Vibes"],
      ["legacy-mindful", "Mindful Moments"],
    ),
  };
}

export function installPilotEvidence(t) {
  const props = pilotProperties();
  const slots = props["แท็ก"].multi_select.map(({ id, name }) => [id, name]);
  const key = createHash("sha256").update(JSON.stringify([pilotId, slots])).digest("base64url");
  if (Object.hasOwn(evidence, key)) throw new Error("Fixture conflicts with existing evidence");
  evidence[key] = ["new-weekend", "new-cozy", null, null];
  t.after(() => { delete evidence[key]; });
}
