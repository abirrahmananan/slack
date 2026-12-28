import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  inferProductTypeFromCategoryName,
  isGadgetProduct,
  isWalletProduct,
  normalizeCategoryProductType,
} from "../src/utils/productTypes.js";

const setupSql = await readFile(new URL("../supabase/setup.sql", import.meta.url), "utf8");

test("infers Gadget and Wallet types from their category names", () => {
  assert.equal(inferProductTypeFromCategoryName(" Gadgets "), "gadget");
  assert.equal(inferProductTypeFromCategoryName("Wallets"), "wallet");
  assert.equal(inferProductTypeFromCategoryName("Electronics"), null);
});

test("upgrades legacy Gadget categories previously configured as Wallet", () => {
  assert.equal(normalizeCategoryProductType("Gadgets", "wallet"), "gadget");
  assert.equal(normalizeCategoryProductType("Gadgets", undefined), "gadget");
  assert.equal(normalizeCategoryProductType("Apparel", "shirt"), "shirt");
});

test("Wallet collections exclude legacy Gadget products", () => {
  assert.equal(isWalletProduct({ type: "wallet", category: "Gadgets" }), false);
  assert.equal(isWalletProduct({ type: "wallet", category: "Wallet" }), true);
  assert.equal(isWalletProduct({ type: "gadget", category: "Gadgets" }), false);
  assert.equal(isGadgetProduct({ type: "wallet", category: "Gadgets" }), true);
  assert.equal(isGadgetProduct({ type: "gadget", category: "Gadgets" }), true);
});

test("database setup accepts Gadget products and reclassifies existing Gadget rows", () => {
  assert.match(setupSql, /check \(type in \('shirt', 'wallet', 'gadget'\)\)/);
  assert.match(
    setupSql,
    /set type = 'gadget'\s+where type = 'wallet'\s+and lower\(trim\(category\)\) in \('gadget', 'gadgets'\)/,
  );
});
