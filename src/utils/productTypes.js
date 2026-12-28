const normalizeCategoryName = (categoryName) =>
  typeof categoryName === "string" ? categoryName.trim().normalize("NFKC").toLocaleLowerCase() : "";

export const inferProductTypeFromCategoryName = (categoryName) => {
  const normalizedName = normalizeCategoryName(categoryName);
  if (["wallet", "wallets"].includes(normalizedName)) return "wallet";
  if (["gadget", "gadgets"].includes(normalizedName)) return "gadget";
  return null;
};

export const normalizeCategoryProductType = (categoryName, productType) => {
  const inferredType = inferProductTypeFromCategoryName(categoryName);
  if (inferredType === "gadget" && productType === "wallet") return "gadget";
  return productType === undefined ? inferredType || undefined : productType;
};

export const isWalletProduct = (product) =>
  product?.type === "wallet"
  && inferProductTypeFromCategoryName(product.category) !== "gadget";

export const isGadgetProduct = (product) =>
  product?.type === "gadget"
  || (product?.type === "wallet" && inferProductTypeFromCategoryName(product.category) === "gadget");

export const getProductTypeLabel = (productType) => ({
  shirt: "T-Shirt",
  wallet: "Wallet",
  gadget: "Gadget",
}[productType] || "Product");
