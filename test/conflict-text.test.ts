import assert from "node:assert/strict";
import { test } from "node:test";
import { graphConflictText, wipBannerText } from "../src/conflictText";

const change = { path: "a", index: " ", work: "M" };
const clash = (path: string) => ({ path, index: "U", work: "U" });

test("the banner counts changes when nothing conflicts", () => {
  assert.deepEqual(wipBannerText([change]), { text: "1 file change in working directory", button: "View Changes" });
  assert.deepEqual(wipBannerText([change, change]), { text: "2 file changes in working directory", button: "View Changes" });
});

test("the banner counts conflicts when a file conflicts", () => {
  assert.deepEqual(wipBannerText([clash("a")]), { text: "1 file conflict in working directory", button: "View Conflict" });
  assert.deepEqual(wipBannerText([clash("a"), clash("b"), change]), { text: "2 file conflicts in working directory", button: "View Conflicts" });
});

test("the graph row names one or many conflicts", () => {
  assert.equal(graphConflictText([change], "develop"), null);
  assert.equal(graphConflictText([clash("a")], "develop"), "A file conflict was found when attempting to merge into develop");
  assert.equal(graphConflictText([clash("a"), clash("b")], "develop"), "2 file conflicts were found when attempting to merge into develop");
});
