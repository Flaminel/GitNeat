import assert from "node:assert/strict";
import test from "node:test";
import { getPending, joinMessage, pendingText, resetPending, setPending, setStripComments } from "../src/pendingMessage";

test("pending message joins summary and description and resets per repository", () => {
  setPending("/a", { summary: " Fix " });
  assert.equal(pendingText("/a"), "Fix");
  setPending("/a", { description: "More\ntext " });
  assert.equal(pendingText("/a"), "Fix\n\nMore\ntext");
  assert.equal(pendingText("/b"), "");
  resetPending("/a");
  assert.deepEqual(getPending("/a"), { summary: "", description: "" });
});

test("strip comments removes lines that start with a hash", () => {
  setStripComments(true);
  assert.equal(joinMessage("Fix", "# note\nkeep # this\n#other"), "Fix\n\nkeep # this");
  setStripComments(false);
  assert.equal(joinMessage("Fix", "# note"), "Fix\n\n# note");
});
