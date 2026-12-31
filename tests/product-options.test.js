import assert from "node:assert/strict";
import test from "node:test";
import {
  getProductSizeOptions,
  getProductChoiceKey,
  hasCompleteProductChoices,
  normalizeOptionTags,
  normalizeProductOptionGroups,
} from "../src/utils/productOptions.js";
import {
  parseSelectedOptions,
  validateProductChoices,
} from "../supabase/functions/place-order/productChoices.js";

test("product tags are trimmed and de-duplicated without losing numeric labels", () => {
  assert.deepEqual(normalizeOptionTags(["  S ", "12", "s", "  "]), ["S", "12"]);
});

test("legacy shirts keep their existing size choices until configured explicitly", () => {
  assert.deepEqual(getProductSizeOptions({ type: "shirt" }), ["S", "M", "L", "XL", "XXL"]);
  assert.deepEqual(getProductSizeOptions({ type: "shirt", sizeOptions: [] }), []);
});

test("named option groups require unique names and at least one value", () => {
  assert.deepEqual(normalizeProductOptionGroups([{ name: "Color", values: ["Red", "Blue"] }]), [
    { name: "Color", values: ["Red", "Blue"] },
  ]);
  assert.throws(
    () => normalizeProductOptionGroups([{ name: "Color", values: ["Red"] }, { name: "color", values: ["Blue"] }]),
    /unique/,
  );
  assert.throws(() => normalizeProductOptionGroups([{ name: "Material", values: [] }]), /at least one choice/);
});

test("all configured size and named choices must be selected", () => {
  const product = {
    type: "shirt",
    sizeOptions: ["10", "12"],
    optionGroups: [{ name: "Color", values: ["Pink", "Black"] }],
  };

  assert.equal(hasCompleteProductChoices(product, "", {}), false);
  assert.equal(hasCompleteProductChoices(product, "10", {}), false);
  assert.equal(hasCompleteProductChoices(product, "10", { Color: "Pink" }), true);
  assert.equal(hasCompleteProductChoices(product, "invalid", { Color: "Pink" }), false);
  assert.equal(hasCompleteProductChoices(product, "10", { Color: "Pink", Extra: "Yes" }), false);
});

test("cart identity keeps different option combinations as separate items", () => {
  const colorPink = getProductChoiceKey("product-1", null, { Color: "Pink" });
  const colorBlack = getProductChoiceKey("product-1", null, { Color: "Black" });
  const reordered = getProductChoiceKey("product-1", null, { Material: "Cotton", Color: "Pink" });
  const sameChoices = getProductChoiceKey("product-1", null, { Color: "Pink", Material: "Cotton" });

  assert.notEqual(colorPink, colorBlack);
  assert.equal(reordered, sameChoices);
});

test("checkout validation accepts configured choices and rejects missing or forged selections", () => {
  const groups = [
    { name: "Color", values: ["Pink", "Black"] },
    { name: "Material", values: ["Cotton", "Linen"] },
  ];

  assert.equal(validateProductChoices(["10", "12"], groups, "12", { Color: "Pink", Material: "Linen" }), "valid");
  assert.equal(validateProductChoices(["10", "12"], groups, "12", { Color: "Pink" }), "invalid-selection");
  assert.equal(validateProductChoices(["10", "12"], groups, "12", { Color: "Pink", Material: "Leather" }), "invalid-selection");
  assert.equal(validateProductChoices(["10", "12"], groups, "XXL", { Color: "Pink", Material: "Linen" }), "invalid-selection");
  assert.equal(validateProductChoices([], [{ name: "Color", values: [] }], null, {}), "invalid-catalog");
  assert.deepEqual(parseSelectedOptions({ Color: " Pink " }), { Color: "Pink" });
  assert.equal(parseSelectedOptions(["Pink"]), null);
});
