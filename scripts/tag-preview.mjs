import { readFileSync, writeFileSync } from "node:fs";

if (process.argv.length > 3 || (process.argv[2] ?? "preview") !== "preview")
  throw Error("Only offline preview is supported");
const {rows, schema, ...snapshot} = JSON.parse(readFileSync("private-phase5/audit.json","utf8"));
const counts = new Map();
const titles = new Map();
const ids = new Set();
const normalize = s => s.normalize().trim().toLowerCase();
const variants = new Map();
const year = s => /^\d{4}$/.test(s);
for (const row of rows) {
  if (ids.has(row.id)) throw Error("Duplicate page in snapshot");
  ids.add(row.id);
  const key = normalize(row.title);
  titles.set(key,(titles.get(key) ?? 0)+1);
  row.original = row.legacy?.multi_select?.map(t=>t.name) ?? [];
  row.original.forEach((name,i)=>{
    if (typeof name !== "string") throw Error("Malformed option on "+row.id);
    const c = counts.get(name) ?? [0,0,0];
    c[Math.min(i,2)]++;
    counts.set(name,c);
    const names = variants.get(normalize(name)) ?? new Set();
    variants.set(normalize(name),names.add(name));
  });
}
const inventory = [...counts].map(([name,[first,second,later]])=>{
  const roles = Number(first>0)+Number(second>0)+Number(later>0);
  const group = !name.trim() || name!==name.trim() || variants.get(normalize(name)).size>1
    ? "Unknown / Ambiguous" : year(name) && first ? "Year" : roles>1 ? "Duplicate / Conflict"
    : second>1 && !year(name) ? "Theme"
    : later && !year(name) ? "Tags" : "Unknown / Ambiguous";
  return {name,first,second,later,group,positionConflict:roles>1};
});
const groups = new Map(inventory.map(v=>[v.name,v.group]));
const preview = rows.map(({id,title,original,legacy,Year,Theme,Tags})=>{
  const notes = [];
  const [first,second,...rest] = original;
  const proposedYear = year(first) && original.filter(year).length===1 ? first : null;
  const proposedTheme = year(first) && groups.get(second)==="Theme" ? second : null;
  const proposedTags = rest.filter(t=>groups.get(t)==="Tags");
  const unresolved = original.filter((t,i)=>i===0 ? !proposedYear : i===1 ? !proposedTheme : groups.get(t)!=="Tags");
  if (!original.length) notes.push("Missing Data: legacy");
  if (!title.trim()) notes.push("Missing Data: title");
  else if (titles.get(normalize(title))>1) notes.push("Duplicate title");
  if (legacy?.type!=="multi_select" || !Array.isArray(legacy.multi_select)) notes.push("Invalid legacy");
  if (new Set(original.map(normalize)).size!==original.length) notes.push("Duplicate option");
  if (original.length && !proposedYear) notes.push("Missing, misplaced or multiple years");
  if (original.length && !proposedTheme) notes.push("Missing or uncertain theme");
  if (unresolved.length) notes.push("Check position, frequency or conflicting roles");
  if (Year || Theme || Tags) notes.push("Reconcile existing destination fields");
  const assigned = [proposedYear,proposedTheme,...proposedTags].filter(v=>v!==null);
  if (JSON.stringify([...assigned,...unresolved].sort())!==JSON.stringify([...original].sort()))
    throw Error("Value loss on "+id);
  return {id,title,original,proposedYear,proposedTheme,proposedTags,unresolved,
    confidence:notes.length?"Review":"High",manualReviewRequired:!!notes.length,
    notes:notes.length?notes:["Legacy convention, unique year, repeated exclusive theme, exclusive trailing tags"]};
});
const review = preview.filter(p=>p.manualReviewRequired);
const summary = {...snapshot,total:rows.length,ready:rows.length-review.length,review:review.length,
  values:inventory.length,unused:schema["แท็ก"].options.filter(o=>!counts.has(o)),
  groups:Object.fromEntries([...new Set(groups.values())].map(g=>[g,inventory.filter(v=>v.group===g).length]))};
for (const [name,data] of Object.entries({summary,inventory,preview,review}))
  writeFileSync("private-phase5/"+name+".json",JSON.stringify(data,null,2),{mode:0o600});
console.log({...summary,unused:summary.unused.length});
