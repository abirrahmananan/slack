import { supabase } from "../lib/supabase";
import { normalizeCategoryProductType } from "./productTypes";

const CATEGORIES_STORAGE_KEY = "shoulder-slack-categories";
const CATEGORIES_SETTING_KEY = "navigation_categories";
export const CATEGORIES_CHANGED_EVENT = "store-categories-changed";

export const getCategorySlug = (name) => name
  .normalize("NFKC")
  .trim()
  .toLocaleLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, "-")
  .replace(/^-|-$/g, "");

const normalizeCategories = (categories) => {
  if (!Array.isArray(categories)) throw new Error("Saved categories must be a list.");

  const slugs = new Set();
  const visibleOrders = new Set();
  return categories.map((category, index) => {
    if (!category || typeof category !== "object") {
      throw new Error("Each saved category must be an object.");
    }

    const name = typeof category.name === "string" ? category.name.trim() : "";
    const slug = typeof category.slug === "string" ? category.slug.trim() : "";
    if (category.aliases !== undefined && !Array.isArray(category.aliases)) {
      throw new Error("Category name history must be a list.");
    }
    const aliases = [...new Map(
      (category.aliases || [])
        .map((alias) => {
          if (typeof alias !== "string") throw new Error("Category name history must contain text.");
          return alias.trim();
        })
        .filter((alias) => alias && alias.toLocaleLowerCase() !== name.toLocaleLowerCase())
        .map((alias) => [alias.toLocaleLowerCase(), alias]),
    ).values()];
    const productType = normalizeCategoryProductType(name, category.productType);
    const showInNav = category.showInNav === undefined ? true : category.showInNav;
    const navOrder = category.navOrder === undefined ? index + 1 : Number(category.navOrder);

    if (!name || !slug) throw new Error("Each category needs a name and page address.");
    if (slugs.has(slug)) throw new Error("Category page addresses must be unique.");
    if (typeof showInNav !== "boolean") throw new Error("Category visibility must be enabled or disabled.");
    if (productType !== undefined && !["shirt", "wallet", "gadget"].includes(productType)) {
      throw new Error("Category product type must be T-Shirt, Wallet, or Gadget.");
    }
    if (!Number.isInteger(navOrder) || navOrder < 1) {
      throw new Error("Every category order must be a positive whole number.");
    }
    if (showInNav && visibleOrders.has(navOrder)) {
      throw new Error("Visible categories must have unique order numbers.");
    }

    slugs.add(slug);
    if (showInNav) visibleOrders.add(navOrder);
    return {
      name,
      slug,
      aliases,
      ...(productType ? { productType } : {}),
      showInNav,
      navOrder,
    };
  });
};

export const getCategories = () => {
  try {
    const categories = JSON.parse(localStorage.getItem(CATEGORIES_STORAGE_KEY) || "[]");
    return Array.isArray(categories) ? categories : [];
  } catch {
    return [];
  }
};

export const loadCategories = async () => {
  if (!supabase) {
    const categories = normalizeCategories(getCategories());
    localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
    return categories;
  }

  const { data, error } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", CATEGORIES_SETTING_KEY)
    .maybeSingle();

  if (error) throw error;

  const categories = normalizeCategories(data ? JSON.parse(data.value) : getCategories());
  localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
  return categories;
};

export const saveCategories = async (categories) => {
  const cleanCategories = normalizeCategories(categories);

  if (supabase) {
    const { error } = await supabase
      .from("site_settings")
      .upsert({ key: CATEGORIES_SETTING_KEY, value: JSON.stringify(cleanCategories) });

    if (error) throw error;
  }

  localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(cleanCategories));
  window.dispatchEvent(new Event(CATEGORIES_CHANGED_EVENT));
  return cleanCategories;
};
