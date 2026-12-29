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
  for (const props of [{},{Theme:multi("Wrong"),Tags:select("Wrong"),Year:select(42)},
    {"แท็ก":multi(null,"Old","Tag")},{Tags:{type:"multi_select",multi_select:42}},
    {"แท็ก":multi("Old","2026")}])
    assert.deepEqual(taxonomy(props),{year:null,theme:null,category:null,tags:[]});
  assert.equal(taxonomy({"แท็ก":multi("2025","Old","2026")}).year,null);
});
