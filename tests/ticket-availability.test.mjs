import assert from "node:assert/strict";
import test from "node:test";
import { getTicketAvailability } from "../src/ticket-availability.mjs";

test("lists the configured tickets and marks only assigned numbers sold", () => {
  assert.deepEqual(getTicketAvailability(5, [2, 5]), [
    { number: 1, sold: false },
    { number: 2, sold: true },
    { number: 3, sold: false },
    { number: 4, sold: false },
    { number: 5, sold: true },
  ]);
});
