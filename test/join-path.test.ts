import assert from "node:assert/strict";
import { test } from "node:test";
import { joinPath } from "../src/repo";

test("joinPath keeps the separator of the base", () => {
  assert.equal(joinPath("/home/a/repo", "dir/file.txt"), "/home/a/repo/dir/file.txt");
  assert.equal(joinPath("C:\\work\\repo", "dir/file.txt"), "C:\\work\\repo\\dir\\file.txt");
  assert.equal(joinPath("C:\\work\\repo\\", "file.txt"), "C:\\work\\repo\\file.txt");
  assert.equal(joinPath("/", "file.txt"), "/file.txt");
});
