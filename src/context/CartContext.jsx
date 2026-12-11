import { useEffect, useMemo, useState } from "react";
import { CartContext, normalizeCartQuantity } from "./cartState";

const CART_STORAGE_KEY = "shoulder-slack-cart";

const readCart = () => {
  try {
    const cart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
    return Array.isArray(cart)
      ? cart
        .filter((item) => item && typeof item.key === "string" && item.product && typeof item.product.id === "string")
        .map((item) => ({ ...item, quantity: normalizeCartQuantity(item.quantity) }))
      : [];
  } catch {
    return [];
  }
};

export const CartProvider = ({ children }) => {
  const [items, setItems] = useState(readCart);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch (error) {
      console.error("Could not persist the shopping cart in this browser.", error);
    }
  }, [items]);

  const value = useMemo(() => ({
    items,
    itemCount: items.reduce((count, item) => count + normalizeCartQuantity(item.quantity), 0),
    addToCart(product, size = null, quantity = 1) {
      if (!product || typeof product.id !== "string") {
        console.error("A cart item must have a valid product ID.");
        return;
      }
      const key = `${product.id}-${size || ""}`;
      const requestedQuantity = normalizeCartQuantity(quantity);
      setItems((currentItems) => {
        const existingItem = currentItems.find((item) => item.key === key);
        if (existingItem) {
          return currentItems.map((item) => item.key === key
            ? { ...item, quantity: normalizeCartQuantity(item.quantity + requestedQuantity) }
            : item);
        }
        return [...currentItems, { key, product, size, quantity: requestedQuantity }];
      });
    },
    updateQuantity(key, quantity) {
      setItems((currentItems) => currentItems.map((item) => item.key === key
        ? { ...item, quantity: normalizeCartQuantity(quantity) }
        : item));
    },
    removeFromCart(key) {
      setItems((currentItems) => currentItems.filter((item) => item.key !== key));
    },
    clearCart() {
      setItems([]);
    },
  }), [items]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};
