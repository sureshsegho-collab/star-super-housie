import assert from "node:assert/strict";
import test from "node:test";
import { generateTicket } from "../src/ticket-generator.mjs";

test("generates valid standard 3-by-9 Tambola tickets", () => {
  for (let run = 0; run < 250; run += 1) {
    const ticket = generateTicket();
    assert.equal(ticket.length, 3);
    assert.ok(ticket.every((row) => row.length === 9 && row.filter((number) => number !== null).length === 5));
    assert.equal(ticket.flat().filter((number) => number !== null).length, 15);

    for (let column = 0; column < 9; column += 1) {
      const numbers = ticket.map((row) => row[column]).filter((number) => number !== null);
      const minimum = column === 0 ? 1 : column * 10;
      const maximum = column === 8 ? 90 : column * 10 + 9;
      assert.ok(numbers.length >= 1 && numbers.length <= 3);
      assert.ok(numbers.every((number, index) =>
        number >= minimum && number <= maximum && (index === 0 || number > numbers[index - 1]),
      ));
    }
  }
});
