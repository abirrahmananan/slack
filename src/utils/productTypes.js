const normalizeCategoryName = (categoryName) =>
  typeof categoryName === "string" ? categoryName.trim().normalize("NFKC").toLocaleLowerCase() : "";

export const getCategoryProductTypeId = (slug) => `category:${slug}`;

export const isCustomCategoryProductType = (productType) =>
  typeof productType === "string"
  && /^category:.+/.test(productType);

export const inferProductTypeFromCategoryName = (categoryName) => {
  const normalizedName = normalizeCategoryName(categoryName);
  if (["wallet", "wallets"].includes(normalizedName)) return "wallet";
  if (["gadget", "gadgets"].includes(normalizedName)) return "gadget";
  if (["shirt", "shirts", "t-shirt", "t-shirts"].includes(normalizedName)) return "shirt";
  return null;
};

export const normalizeCategoryProductType = (categoryName, productType) => {
  const inferredType = inferProductTypeFromCategoryName(categoryName);
  const configuredType = typeof productType === "string" ? productType.trim() : productType;
  if (configuredType !== undefined
    && !["shirt", "wallet", "gadget"].includes(configuredType)
    && !isCustomCategoryProductType(configuredType)) {
    throw new Error("Category product type must be a built-in type or a category type.");
  }
  if (inferredType === "gadget" && configuredType === "wallet") return "gadget";
  return configuredType === undefined ? inferredType || undefined : configuredType;
};

export const isWalletProduct = (product) =>
  product?.type === "wallet"
  && inferProductTypeFromCategoryName(product.category) !== "gadget";

export const isGadgetProduct = (product) =>
  product?.type === "gadget"
  || (product?.type === "wallet" && inferProductTypeFromCategoryName(product.category) === "gadget");

export const getProductTypeLabel = (productType, categories = []) => {
  const builtInLabel = ({
    shirt: "T-Shirt",
    wallet: "Wallet",
    gadget: "Gadget",
  })[productType];
  if (builtInLabel) return builtInLabel;

  const category = categories.find(
    (item) => getCategoryProductTypeId(item.slug) === productType,
  );
  if (category) return category.name;
  if (isCustomCategoryProductType(productType)) {
    return productType.slice("category:".length).replace(/-/g, " ");
  }
  return productType || "Product";
};
