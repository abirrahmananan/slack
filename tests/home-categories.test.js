import assert from "node:assert/strict";
import test from "node:test";
import { getHomeCategoryDisplay } from "../src/utils/homeCategories.js";

test("shows store pages in order and avoids duplicating products matched by category aliases", () => {
  const categories = [
    { name: "Women's collection", navOrder: 2, aliases: ["Ladies"] },
    { name: "Accessories", navOrder: 1, aliases: [] },
  ];
  const products = [
    { category: "Ladies" },
    { category: "Anime" },
    { category: "Anime" },
    { category: "wallet" },
    { category: "Gadgets" },
  ];

  const { categoryFilters } = getHomeCategoryDisplay([], categories, products);

  assert.deepEqual(categoryFilters.map((category) => category.label), [
    "Accessories",
    "Women's collection",
    "Anime",
  ]);
  assert.deepEqual(categoryFilters[1].matchNames, ["women's collection", "ladies"]);
});

test("shows five total filter buttons and puts the remaining categories under More", () => {
  const fixedFilters = [
    { value: "all", label: "All products" },
    { value: "type:shirt", label: "T-Shirts" },
    { value: "type:wallet", label: "Wallets" },
    { value: "type:gadget", label: "Gadgets" },
  ];
  const categories = Array.from({ length: 6 }, (_, index) => ({
    name: `Collection ${index + 1}`,
    navOrder: index + 1,
  }));
  const moreThanFive = getHomeCategoryDisplay(fixedFilters, categories, []);
  const exactlyFive = getHomeCategoryDisplay(fixedFilters, categories.slice(0, 1), []);

  assert.equal(moreThanFive.visibleFilters.length, 5);
  assert.deepEqual(moreThanFive.visibleFilters.map((filter) => filter.label), [
    "All products",
    "T-Shirts",
    "Wallets",
    "Gadgets",
    "Collection 1",
  ]);
  assert.deepEqual(moreThanFive.moreFilters.map((filter) => filter.label), [
    "Collection 2",
    "Collection 3",
    "Collection 4",
    "Collection 5",
    "Collection 6",
  ]);
  assert.equal(moreThanFive.hasMoreCategories, true);
  assert.equal(exactlyFive.visibleFilters.length, 5);
  assert.equal(exactlyFive.moreFilters.length, 0);
  assert.equal(exactlyFive.hasMoreCategories, false);
});
