import test from "node:test";
import assert from "node:assert/strict";
import { taxonomy, matchesFilters } from "../app/lib/taxonomy.ts";

const select = name => ({ type:"select", select:{ name } });
const multi = (...values) => ({ type:"multi_select", multi_select:values.map(name=>({name})) });
const legacy = { "แท็ก":multi("2025","Old","Art") };

test("select and multi-select override legacy, preserve unknown labels and deduplicate",()=>{
  const item = taxonomy({...legacy,Year:select("2026"), Theme:select("New"),Tags:multi("Artist","Artist","未知")});
  assert.deepEqual(item,{year:"2026",theme:"New",category:"New",tags:["Artist","未知"]});
  for (const filters of [{year:"2026"},{theme:"New"},{tag:"未知"},{year:"2026",theme:"New",tag:"Artist"}])
    assert.ok(matchesFilters(item,filters));
  for (const filters of [{year:"202"},{theme:"Ne"},{tag:"Art"},{year:"2026",theme:"Old"}])
    assert.equal(matchesFilters(item,filters),false);
});

test("empty transition columns retain legacy values, malformed fields never shift slots",()=>{
  assert.deepEqual(taxonomy({...legacy,Year:{type:"select",select:null},Tags:multi()}),
    {year:"2025",theme:"Old",category:"Old",tags:["Art"]});
  for (const props of [{}, {Theme:multi("Wrong"), Tags:select("Wrong"), Year:select(42)},
    {"แท็ก":{type:"multi_select",multi_select:42}}, {Tags:{type:"multi_select",multi_select:42}}])
    assert.deepEqual(taxonomy(props), {year:null, theme:null, category:null, tags:[]});
  assert.deepEqual(taxonomy({"แท็ก":multi(null, "Old", null, "Tag")}),
    {year:null, theme:"Old", category:"Old", tags:["Tag"]});
});

const weekly = "Weekly Theme";
for (const [values, year, theme, tags] of [
  [["2026", weekly, "Fashion", "2025"], "2026", weekly, ["Fashion", "2025"]],
  [["2025", weekly, "2026"], "2025", weekly, ["2026"]],
  [["2026", weekly], "2026", weekly, []],
  [["2026"], "2026", null, []],
  [[], null, null, []],
  [["2026", weekly, "Art", weekly, "Art"], "2026", weekly, ["Art", weekly, "Art"]],
  [["Old", "2026"], "Old", "2026", []],
  [["2025", null, "2026"], "2025", null, ["2026"]],
]) {
  test("legacy positions survive publication in 2027: " + JSON.stringify(values), () => {
    const item = taxonomy({
      "แท็ก": multi(...values),
      "Published Date": { type: "date", date: { start: "2027-01-01" } },
    });
    assert.deepEqual(item, { year, theme, category: theme, tags });
  });
}

test("legacy filters compare only the requested positions across records", () => {
  const items = [multi("2026", weekly, "Fashion", "2025"), multi("2025", "Fashion", weekly)]
    .map(value => taxonomy({"แท็ก": value}));
  const filter = facets => items.filter(item => matchesFilters(item, facets));
  assert.deepEqual(filter({tag:"2025"}), [items[0]]);
  assert.deepEqual(filter({year:"2025"}), [items[1]]);
  assert.deepEqual(filter({theme:"Fashion", tag:weekly}), [items[1]]);
  assert.deepEqual(filter({year:"2026", theme:weekly, tag:"Fashion"}), [items[0]]);
  assert.deepEqual(filter({theme:weekly, tag:"2026"}), []);
});
