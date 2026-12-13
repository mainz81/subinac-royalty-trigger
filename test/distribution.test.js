const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateSplit,
  formatStroops,
  parseXlmToStroops,
} = require("../lib/distribution");

test("splits 5 XLM into the established Subinac percentages", () => {
  const split = calculateSplit("5");

  assert.equal(split.amount, "5.0000000");
  assert.deepEqual(
    split.shares.map((share) => share.amount),
    ["1.0625000", "1.0625000", "1.0625000", "1.0625000", "0.7500000"]
  );
  assert.deepEqual(
    split.shares.map((share) => share.percent),
    [21.25, 21.25, 21.25, 21.25, 15]
  );
});

test("always allocates every stroop without overpaying", () => {
  for (const amount of ["0.0000005", "0.1234567", "1", "7.7777777", "443.0022388"]) {
    const split = calculateSplit(amount);
    const allocated = split.shares.reduce((sum, share) => sum + share.stroops, 0n);
    assert.equal(allocated, split.totalStroops);
  }
});

test("assigns an indivisible remainder to Core Phore", () => {
  const split = calculateSplit("0.0000005");
  assert.deepEqual(split.shares.map((share) => share.amount), [
    "0.0000001",
    "0.0000001",
    "0.0000001",
    "0.0000001",
    "0.0000001",
  ]);
});

test("accepts Stellar's seven decimal precision", () => {
  assert.equal(parseXlmToStroops("12.3456789"), 123456789n);
  assert.equal(formatStroops(123456789n), "12.3456789");
});

test("rejects invalid, zero, negative, and over-precise amounts", () => {
  for (const amount of ["", "0", "-1", "1.00000001", "1e3", "five"]) {
    assert.throws(() => calculateSplit(amount));
  }
});
