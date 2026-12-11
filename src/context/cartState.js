import { createContext } from "react";

export const MAX_CART_ITEM_QUANTITY = 10;

export const normalizeCartQuantity = (value) => {
  const quantity = Number(value);
  if (!Number.isFinite(quantity)) return 1;
  return Math.min(MAX_CART_ITEM_QUANTITY, Math.max(1, Math.floor(quantity)));
};

export const CartContext = createContext(null);
