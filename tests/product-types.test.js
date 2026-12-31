import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getCategoryProductTypeId,
  getProductTypeLabel,
  inferProductTypeFromCategoryName,
  isCustomCategoryProductType,
  isGadgetProduct,
  isWalletProduct,
  normalizeCategoryProductType,
} from "../src/utils/productTypes.js";

const setupSql = await readFile(new URL("../supabase/setup.sql", import.meta.url), "utf8");
const customProductTypesMigration = await readFile(
  new URL("../supabase/migrations/20261231105738_allow_custom_product_types.sql", import.meta.url),
  "utf8",
);

test("infers built-in product types from their category names", () => {
  assert.equal(inferProductTypeFromCategoryName(" Gadgets "), "gadget");
  assert.equal(inferProductTypeFromCategoryName("Wallets"), "wallet");
  assert.equal(inferProductTypeFromCategoryName("T-Shirts"), "shirt");
  assert.equal(inferProductTypeFromCategoryName("Electronics"), null);
});

test("upgrades legacy Gadget categories previously configured as Wallet", () => {
  assert.equal(normalizeCategoryProductType("Gadgets", "wallet"), "gadget");
  assert.equal(normalizeCategoryProductType("Gadgets", undefined), "gadget");
  assert.equal(normalizeCategoryProductType("Apparel", "shirt"), "shirt");
});

test("supports a stable, human-labeled product type for each custom category", () => {
  const productType = getCategoryProductTypeId("women-s-collection");
  const categories = [{ name: "Women's collection", slug: "women-s-collection" }];

  assert.equal(isCustomCategoryProductType(productType), true);
  assert.equal(normalizeCategoryProductType("Women's collection", productType), productType);
  assert.equal(getProductTypeLabel(productType, categories), "Women's collection");
});

test("Wallet collections exclude legacy Gadget products", () => {
  assert.equal(isWalletProduct({ type: "wallet", category: "Gadgets" }), false);
  assert.equal(isWalletProduct({ type: "wallet", category: "Wallet" }), true);
  assert.equal(isWalletProduct({ type: "gadget", category: "Gadgets" }), false);
  assert.equal(isGadgetProduct({ type: "wallet", category: "Gadgets" }), true);
  assert.equal(isGadgetProduct({ type: "gadget", category: "Gadgets" }), true);
});

test("database setup allows custom non-empty product types and preserves Gadget migration", () => {
  assert.match(setupSql, /check \(length\(trim\(type\)\) > 0\)/);
  assert.match(
    setupSql,
    /set type = 'gadget'\s+where type = 'wallet'\s+and lower\(trim\(category\)\) in \('gadget', 'gadgets'\)/,
  );
  assert.match(customProductTypesMigration, /drop constraint if exists products_type_check/i);
  assert.match(customProductTypesMigration, /check \(length\(trim\(type\)\) > 0\)/i);
});
