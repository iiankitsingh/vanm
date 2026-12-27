import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Compile the actual component with the existing TypeScript dev dependency.
// No browser, API, flight data, or additional test dependency is needed.
function load(relative) {
  const file = fileURLToPath(new URL(relative, import.meta.url));
  const source = readFileSync(file, "utf8");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2023, esModuleInterop: true,
  }, fileName: file }).outputText;
  const module = { exports: {} };
  const fromFile = createRequire(file);
  const resolve = name => name === "../utils/formatPrice"
    ? load("../src/utils/formatPrice.ts") : name === "../utils/defaultFilters"
    ? load("../src/utils/defaultFilters.ts") : fromFile(name);
  new Function("exports", "require", "module", js)(module.exports, resolve, module);
  return module.exports;
}

const { FilterPanel } = load("../src/components/FilterPanel.tsx");
const filters = {
  stops: "all", maxPrice: 1000,
  departureTimes: { morning: false, afternoon: false, evening: false, night: false },
  airlines: [],
};
function render(stops, isOpen) {
  return renderToStaticMarkup(React.createElement(FilterPanel, {
    minPrice: 100, maxPrice: 1000, airlinesList: ["XX", "YY"],
    filters: { ...filters, stops }, onChange: () => {}, isOpen, onClose: () => {},
  }));
}
function radios(html) {
  return [...html.matchAll(/<input\b[^>]*type="radio"[^>]*>/g)].map(([tag]) => ({
    name: tag.match(/\bname="([^"]+)"/)?.[1], checked: /\bchecked=""/.test(tag),
  }));
}

test("both mounted stop groups have independent names and the same selected filter", () => {
  for (const [stops, selected] of [["all", 0], ["non-stop", 1], ["1-stop", 2]]) {
    for (const open of [true, false]) {
      const r = radios(render(stops, open));
      assert.equal(r.length, 6);
      assert.equal(new Set(r.slice(0,3).map(x=>x.name)).size, 1);
      assert.equal(new Set(r.slice(3).map(x=>x.name)).size, 1);
      assert.notEqual(r[0].name,r[3].name);
      assert.deepEqual(r.flatMap((x,i)=>x.checked?[i]:[]),[selected,selected+3]);
    }
  }
});

test("closed mobile drawer is inert and hidden from accessibility, open drawer is not", () => {
  for (const open of [true,false]) {
    const markup=render("all",open);
    const drawer=markup.match(/<div\b[^>]*class="fixed inset-0 z-50 lg:hidden[^"]*"[^>]*>/)?.[0];
    assert.ok(drawer);
    assert.equal(/\binert=""/.test(drawer),!open);
    assert.ok(drawer.includes(`aria-hidden="${!open}"`));
    assert.match(markup,/aria-label="Close filters"/);
  }
});

test("clearing filters restores the exact current price limit and independent default choices", () => {
  const {defaultFilters}=load("../src/utils/defaultFilters.ts");
  const a=defaultFilters(0), b=defaultFilters(0);
  assert.equal(a.maxPrice,0);
  a.airlines.push("ZZ");a.departureTimes.morning=true;
  assert.deepEqual(b,{stops:"all",maxPrice:0,departureTimes:{morning:false,afternoon:false,evening:false,night:false},airlines:[]});
});
