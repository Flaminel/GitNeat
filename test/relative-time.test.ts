import { test } from "node:test";
import assert from "node:assert/strict";
import { relativeTime } from "../src/relativeTime";

const now = 1_800_000_000;
const ago = (seconds: number) => relativeTime(now - seconds, now);
const hour = 3600;
const day = 24 * hour;

test("relativeTime follows the GitKraken buckets", () => {
  assert.equal(ago(30 * 60), null);
  assert.equal(ago(90 * 60), "1 hour ago");
  assert.equal(ago(23 * hour + 1800), "23 hours ago");
  assert.equal(ago(24 * hour + 400), "yesterday");
  assert.equal(ago(2 * day), "2 days ago");
  assert.equal(ago(9 * day), "a week ago");
  assert.equal(ago(25 * day), "3 weeks ago");
  assert.equal(ago(45 * day), "a month ago");
  assert.equal(ago(100 * day), "3 months ago");
  assert.equal(ago(400 * day), "a year ago");
});
