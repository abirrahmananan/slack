import assert from "node:assert/strict";
import test from "node:test";
import { MAX_CART_ITEM_QUANTITY, normalizeCartQuantity } from "../src/context/cartState.js";

test("cart quantities stay within checkout limits", () => {
  assert.equal(normalizeCartQuantity(3), 3);
  assert.equal(normalizeCartQuantity("4"), 4);
  assert.equal(normalizeCartQuantity(0), 1);
  assert.equal(normalizeCartQuantity(-2), 1);
  assert.equal(normalizeCartQuantity(2.9), 2);
  assert.equal(normalizeCartQuantity(Number.NaN), 1);
  assert.equal(normalizeCartQuantity(MAX_CART_ITEM_QUANTITY + 5), MAX_CART_ITEM_QUANTITY);
});
