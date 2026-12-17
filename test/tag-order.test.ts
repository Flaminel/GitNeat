import assert from "node:assert/strict";
import test from "node:test";
import { compareTags } from "../src/tagOrder";

test("non version tags come first, then versions newest first", () => {
  const names = ["v1", "v3", "zzz", "v2", "aaa", "v4"];
  assert.deepEqual([...names].sort(compareTags), ["aaa", "zzz", "v4", "v3", "v2", "v1"]);
});

test("release sorts above its prerelease", () => {
  assert.deepEqual(["1.0.0-rc.1", "1.0.0", "1.2.0", "Beta"].sort(compareTags), ["Beta", "1.2.0", "1.0.0", "1.0.0-rc.1"]);
});
