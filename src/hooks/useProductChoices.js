import { useState } from "react";
import {
  getProductOptionGroups,
  getProductSizeOptions,
  hasCompleteProductChoices,
  normalizeSelectedOptions,
} from "../utils/productOptions";

export const useProductChoices = (product, initialSize = "", initialOptions = {}) => {
  const sizeOptions = getProductSizeOptions(product);
  const optionGroups = getProductOptionGroups(product);
  const schemaKey = JSON.stringify([product?.id, sizeOptions, optionGroups]);
  const [choices, setChoices] = useState(() => ({
    schemaKey,
    size: initialSize || "",
    selectedOptions: normalizeSelectedOptions(initialOptions),
  }));
  const activeChoices = choices.schemaKey === schemaKey
    ? choices
    : { schemaKey, size: "", selectedOptions: {} };

  const setSize = (size) => {
    setChoices((current) => ({
      ...(current.schemaKey === schemaKey ? current : activeChoices),
      size,
    }));
  };

  const setOption = (name, value) => {
    setChoices((current) => ({
      ...(current.schemaKey === schemaKey ? current : activeChoices),
      selectedOptions: normalizeSelectedOptions({
        ...(current.schemaKey === schemaKey ? current.selectedOptions : activeChoices.selectedOptions),
        [name]: value,
      }),
    }));
  };

  return {
    size: activeChoices.size,
    setSize,
    selectedOptions: activeChoices.selectedOptions,
    setOption,
    sizeOptions,
    optionGroups,
    choicesComplete: hasCompleteProductChoices(product, activeChoices.size, activeChoices.selectedOptions),
  };
};
