const cleanString = (value, maxLength) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= maxLength
    ? value.trim()
    : null;

const isRecord = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export const parseSelectedOptions = (value) => {
  if (value === undefined || value === null) return {};
  if (!isRecord(value) || Object.keys(value).length > 20) return null;

  const parsed = {};
  for (const [rawName, rawValue] of Object.entries(value)) {
    const name = cleanString(rawName, 60);
    const option = cleanString(rawValue, 80);
    if (!name || !option || Object.prototype.hasOwnProperty.call(parsed, name)) return null;
    Object.defineProperty(parsed, name, { value: option, enumerable: true, configurable: true, writable: true });
  }
  return parsed;
};

export const parseProductOptionGroups = (value) => {
  if (!Array.isArray(value) || value.length > 20) return null;
  const names = new Set();
  const groups = [];
  for (const group of value) {
    if (!isRecord(group)) return null;
    const name = cleanString(group.name, 60);
    if (!name || !Array.isArray(group.values) || group.values.length < 1 || group.values.length > 50) return null;
    const normalizedName = name.toLocaleLowerCase();
    if (names.has(normalizedName)) return null;
    names.add(normalizedName);
    const values = [];
    const seenValues = new Set();
    for (const rawValue of group.values) {
      const option = cleanString(rawValue, 80);
      if (!option || seenValues.has(option.toLocaleLowerCase())) return null;
      values.push(option);
      seenValues.add(option.toLocaleLowerCase());
    }
    groups.push({ name, values });
  }
  return groups;
};

export const validateProductChoices = (sizeOptions, optionGroups, size, selectedOptions) => {
  if (
    !Array.isArray(sizeOptions)
    || sizeOptions.some((option) => typeof option !== "string" || !option.trim() || option.length > 80)
    || !parseProductOptionGroups(optionGroups)
  ) {
    return "invalid-catalog";
  }

  const groups = parseProductOptionGroups(optionGroups);
  if (sizeOptions.length > 0 && (!size || !sizeOptions.includes(size))) return "invalid-selection";
  if (sizeOptions.length === 0 && size) return "invalid-selection";

  const selectedNames = Object.keys(selectedOptions);
  if (
    selectedNames.length !== groups.length
    || groups.some((group) =>
      !Object.prototype.hasOwnProperty.call(selectedOptions, group.name)
      || !group.values.includes(selectedOptions[group.name])
    )
  ) {
    return "invalid-selection";
  }
  return "valid";
};
