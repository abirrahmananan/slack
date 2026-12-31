export const DEFAULT_SHIRT_SIZE_OPTIONS = ["S", "M", "L", "XL", "XXL"];

export const normalizeOptionTags = (tags) => {
  if (!Array.isArray(tags)) throw new Error("Product choices must be a list of tags.");
  if (tags.length > 50) throw new Error("A product can have at most 50 choices in one list.");

  const seen = new Set();
  return tags.reduce((normalized, value) => {
    if (typeof value !== "string") throw new Error("Product choice tags must be text.");
    const tag = value.trim();
    if (!tag) return normalized;
    if (tag.length > 80) throw new Error("Product choice tags must be 80 characters or fewer.");
    const normalizedTag = tag.toLocaleLowerCase();
    if (!seen.has(normalizedTag)) {
      seen.add(normalizedTag);
      normalized.push(tag);
    }
    return normalized;
  }, []);
};

export const normalizeProductOptionGroups = (groups) => {
  if (!Array.isArray(groups)) throw new Error("Product option groups must be a list.");
  if (groups.length > 20) throw new Error("A product can have at most 20 option groups.");

  const seenNames = new Set();
  return groups.map((group) => {
    const name = typeof group?.name === "string" ? group.name.trim() : "";
    if (!name || name.length > 60) {
      throw new Error("Each option group needs a name of 1 to 60 characters.");
    }
    const normalizedName = name.toLocaleLowerCase();
    if (seenNames.has(normalizedName)) {
      throw new Error("Option group names must be unique.");
    }
    seenNames.add(normalizedName);

    const values = normalizeOptionTags(group.values);
    if (!values.length) throw new Error(`Add at least one choice to ${name}.`);
    return { name, values };
  });
};

export const getProductSizeOptions = (product) => {
  if (Array.isArray(product?.sizeOptions)) return normalizeOptionTags(product.sizeOptions);
  if (product?.sizeOptions !== undefined && product.sizeOptions !== null) {
    throw new Error("Product size choices are not configured correctly.");
  }
  return product?.type === "shirt" ? DEFAULT_SHIRT_SIZE_OPTIONS : [];
};

export const getProductOptionGroups = (product) =>
  normalizeProductOptionGroups(Array.isArray(product?.optionGroups) ? product.optionGroups : []);

export const normalizeSelectedOptions = (options) => {
  if (!options || typeof options !== "object" || Array.isArray(options)) return {};
  return Object.fromEntries(
    Object.entries(options)
      .filter(([name, value]) => typeof name === "string" && name.trim() && typeof value === "string" && value.trim())
      .map(([name, value]) => [name.trim(), value.trim()])
      .sort(([left], [right]) => left.localeCompare(right)),
  );
};

export const hasCompleteProductChoices = (product, size, selectedOptions = {}) => {
  const sizes = getProductSizeOptions(product);
  const groups = getProductOptionGroups(product);
  const selected = normalizeSelectedOptions(selectedOptions);

  return (sizes.length === 0 || sizes.includes(size))
    && groups.length === Object.keys(selected).length
    && groups.every((group) => group.values.includes(selected[group.name]));
};

export const getProductChoiceKey = (productId, size, selectedOptions = {}) =>
  `${productId}-${size || ""}-${JSON.stringify(normalizeSelectedOptions(selectedOptions))}`;
