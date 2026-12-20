import assert from "node:assert/strict";
import test from "node:test";
import { formatCountdown } from "../src/countdown.mjs";

test("formats a scheduled countdown with days and clock units", () => {
  assert.equal(formatCountdown("2026-01-02T03:04:05Z", Date.parse("2026-01-01T00:00:00Z")), "1d 03:04:05");
});

test("never displays a negative countdown after the scheduled time", () => {
  assert.equal(formatCountdown("2026-01-01T00:00:00Z", Date.parse("2026-01-01T00:00:10Z")), "00:00:00");
});

test("handles games without a scheduled time", () => {
  assert.equal(formatCountdown(null), "Start time not set");
});
