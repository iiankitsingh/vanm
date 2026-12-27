import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const source = fileURLToPath(new URL("../src/utils/localDate.ts", import.meta.url));
const js = ts.transpileModule(readFileSync(source, "utf8"), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2023},
}).outputText;
const module={exports:{}};
new Function("exports","module",js)(module.exports,module);
const { formatLocalDate,parseLocalDate,calendarDays }=module.exports;

test("date-only values round trip and reject nonexistent dates across time zones", () => {
  const original=process.env.TZ;
  try {
    for(const zone of ["Asia/Kolkata","America/Los_Angeles","UTC","Pacific/Auckland"]) {
      process.env.TZ=zone;
      for(const day of ["2028-02-29","2027-01-01","2027-12-31","0001-01-01"]) {
        assert.equal(formatLocalDate(parseLocalDate(day)),day,zone);
      }
      for(const bad of ["2027-02-29","2027-13-01","2027-04-31","2027-00-00","2027-1-2","0000-01-01","2027-01-01T00:00:00Z"]) {
        assert.equal(parseLocalDate(bad),null,zone);
      }
    }
  } finally {if(original===undefined)delete process.env.TZ;else process.env.TZ=original;}
});

test("today is local rather than UTC, and clamped calendar begins on the same date", () => {
  const original=process.env.TZ;
  try {
    const instant=new Date("2027-01-10T19:00:00Z");
    for(const [zone,today,next] of [["Asia/Kolkata","2027-01-11","2027-01-12"],["America/Los_Angeles","2027-01-10","2027-01-11"]]) {
      process.env.TZ=zone;
      assert.equal(formatLocalDate(instant),today);
      const days=calendarDays(today,instant);
      assert.equal(days.length,35);
      assert.equal(formatLocalDate(days[0]),today);
      assert.equal(formatLocalDate(days[1]),next);
      assert.equal(new Set(days.map(formatLocalDate)).size,35);
    }
  } finally {if(original===undefined)delete process.env.TZ;else process.env.TZ=original;}
});

test("35 local calendar days stay consecutive through spring and autumn DST", () => {
  const original=process.env.TZ;
  try {
    process.env.TZ="America/Los_Angeles";
    for(const anchor of ["2027-03-14","2027-11-07"]) {
      const expectedStart=new Date(anchor+"T12:00:00Z"); expectedStart.setUTCDate(expectedStart.getUTCDate()-7);
      const earlier=new Date("2027-01-01T12:00:00Z");
      const actual=calendarDays(anchor,earlier).map(formatLocalDate);
      const expected=Array.from({length:35},(_,i)=>{const day=new Date(expectedStart);day.setUTCDate(day.getUTCDate()+i);return day.toISOString().slice(0,10);});
      assert.deepEqual(actual,expected);
    }
    assert.deepEqual(calendarDays("invalid"),[]);
  } finally {if(original===undefined)delete process.env.TZ;else process.env.TZ=original;}
});
