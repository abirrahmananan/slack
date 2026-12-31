const CORE_CATEGORY_NAMES = new Set(["shirt", "t-shirt", "t-shirts", "wallet", "wallets", "gadget", "gadgets"]);
const normalizeName = (name) => name.trim().toLocaleLowerCase();

export const getHomeCategoryDisplay = (fixedFilters, storeCategories, products) => {
  const categoryPages = [...storeCategories]
    .sort((first, second) => (first.navOrder || 0) - (second.navOrder || 0))
    .filter((category) => typeof category.name === "string"
      && category.name.trim()
      && !CORE_CATEGORY_NAMES.has(normalizeName(category.name)))
    .map((category) => ({
      value: `category:${category.name.trim()}`,
      label: category.name.trim(),
      matchNames: [category.name, ...(category.aliases || [])].map(normalizeName),
    }));
  const pageCategoryNames = new Set(categoryPages.flatMap((category) => category.matchNames));
  const productCategoryNames = [...new Set(
    products
      .map((product) => typeof product.category === "string" ? product.category.trim() : "")
      .filter((category) => category
        && !CORE_CATEGORY_NAMES.has(normalizeName(category))
        && !pageCategoryNames.has(normalizeName(category))),
  )]
    .sort((first, second) => first.localeCompare(second))
    .map((category) => ({
      value: `category:${category}`,
      label: category,
      matchNames: [normalizeName(category)],
    }));
  const categoryFilters = [...categoryPages, ...productCategoryNames];
  const filters = [...fixedFilters, ...categoryFilters];
  const visibleFilters = filters.slice(0, 5);
  const moreFilters = filters.slice(5);

  return {
    categoryFilters,
    visibleFilters,
    moreFilters,
    hasMoreCategories: moreFilters.length > 0,
  };
};
