import { supabase } from "../lib/supabase";
import { getCategories, loadCategories } from "./categories";

const NAVBAR_SETTING_KEY = "navbar_pages";
const NAVBAR_STORAGE_KEY = "shoulder-slack-navbar-pages";
export const NAVBAR_SETTINGS_CHANGED_EVENT = "store-navbar-settings-changed";

const defaultPages = [
  { id: "home", label: "Home", path: "/", defaultOrder: 1 },
  { id: "wallet", label: "Wallet", path: "/wallet", defaultOrder: 2 },
  { id: "tshirt", label: "T-Shirt", path: "/tshirt", defaultOrder: 3 },
  { id: "cart", label: "Cart", path: "/cart", defaultOrder: 4 },
];

const normalizePreferences = (preferences) => {
  if (!Array.isArray(preferences)) throw new Error("Navbar settings must be a list.");

  const pageIds = new Set();
  const visibleOrders = new Set();
  return preferences.map((preference) => {
    const id = typeof preference?.id === "string" ? preference.id.trim() : "";
    const visible = preference?.visible;
    const order = Number(preference?.order);

    if (!id) throw new Error("Each navbar page needs an identifier.");
    if (pageIds.has(id)) throw new Error("Navbar page identifiers must be unique.");
    if (typeof visible !== "boolean") throw new Error("Choose whether each page is visible.");
    if (!Number.isInteger(order) || order < 1) {
      throw new Error("Every navbar order must be a positive whole number.");
    }
    if (visible && visibleOrders.has(order)) {
      throw new Error("Visible navbar pages must have unique order numbers.");
    }

    pageIds.add(id);
    if (visible) visibleOrders.add(order);
    return { id, visible, order };
  });
};

const getStoredPreferences = () => {
  try {
    const preferences = JSON.parse(localStorage.getItem(NAVBAR_STORAGE_KEY) || "[]");
    return Array.isArray(preferences) ? normalizePreferences(preferences) : [];
  } catch {
    return [];
  }
};

const buildPages = (categories, preferences) => {
  const savedPreferences = normalizePreferences(preferences);
  const preferenceById = new Map(savedPreferences.map((page) => [page.id, page]));
  const highestSavedOrder = savedPreferences.reduce(
    (highestOrder, page) => Math.max(highestOrder, page.order),
    0,
  );
  const categoryPages = [...categories]
    .map((category, index) => ({ category, index }))
    .sort((first, second) =>
      (first.category.navOrder ?? first.index + 1) - (second.category.navOrder ?? second.index + 1),
    )
    .map(({ category }, index) => ({
      id: `category:${category.slug}`,
      label: category.name,
      path: `/category/${category.slug}`,
      defaultVisible: category.showInNav !== false,
      defaultOrder: Math.max(defaultPages.length, highestSavedOrder) + index + 1,
    }));

  return [...defaultPages, ...categoryPages]
    .map((page) => {
      const saved = preferenceById.get(page.id);
      return {
        id: page.id,
        label: page.label,
        path: page.path,
        visible: saved?.visible ?? page.defaultVisible ?? true,
        order: saved?.order ?? page.defaultOrder,
      };
    })
    .sort((first, second) => first.order - second.order || first.id.localeCompare(second.id));
};

export const getNavbarPages = () => buildPages(getCategories(), getStoredPreferences());

const loadPreferences = async () => {
  if (!supabase) return getStoredPreferences();

  const { data, error } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", NAVBAR_SETTING_KEY)
    .maybeSingle();

  if (error) throw error;

  const saved = data ? JSON.parse(data.value) : getStoredPreferences();
  const preferences = normalizePreferences(saved);
  localStorage.setItem(NAVBAR_STORAGE_KEY, JSON.stringify(preferences));
  return preferences;
};

export const loadNavbarConfiguration = async () => {
  const [categories, preferences] = await Promise.all([loadCategories(), loadPreferences()]);
  return { categories, pages: buildPages(categories, preferences) };
};

export const saveNavbarPages = async (pages) => {
  const preferences = normalizePreferences(pages.map(({ id, visible, order }) => ({
    id,
    visible,
    order,
  })));

  if (supabase) {
    const { error } = await supabase
      .from("site_settings")
      .upsert({ key: NAVBAR_SETTING_KEY, value: JSON.stringify(preferences) });

    if (error) throw error;
  }

  localStorage.setItem(NAVBAR_STORAGE_KEY, JSON.stringify(preferences));
  window.dispatchEvent(new Event(NAVBAR_SETTINGS_CHANGED_EVENT));
  return buildPages(getCategories(), preferences);
};
