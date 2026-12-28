import { supabase } from "../lib/supabase";

const META_PIXEL_KEYS = ["meta_pixel_enabled", "meta_pixel_id"];
const ATTRIBUTION_STORAGE_KEY = "shoulder-slack-meta-attribution";
const PURCHASE_STORAGE_PREFIX = "shoulder-slack-meta-purchase:";
const PIXEL_RUNTIME_STATE_KEY = "__shoulderSlackMetaPixelRuntime";
const META_PIXEL_READY_EVENT = "meta-pixel-ready";
const EVENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const trackedPurchaseIds = new Set();
let activePixelId = "";

const getPixelRuntimeState = () => {
  if (typeof window === "undefined") {
    return { initializedPixelIds: new Set(), lastPageViewKey: "" };
  }

  if (!window[PIXEL_RUNTIME_STATE_KEY]) {
    window[PIXEL_RUNTIME_STATE_KEY] = {
      initializedPixelIds: new Set(),
      lastPageViewKey: "",
    };
  }
  return window[PIXEL_RUNTIME_STATE_KEY];
};

export const loadPublicMetaPixelSettings = async () => {
  if (!supabase) return { enabled: false, pixelId: "" };

  const { data, error } = await supabase
    .from("site_settings")
    .select("key,value")
    .in("key", META_PIXEL_KEYS);
  if (error) throw error;

  const settings = new Map((data || []).map(({ key, value }) => [key, value]));
  const pixelId = String(settings.get("meta_pixel_id") || "").trim();
  return {
    enabled: settings.get("meta_pixel_enabled") === "true" && /^\d+$/.test(pixelId),
    pixelId,
  };
};

const ensureMetaPixel = () => {
  if (typeof window === "undefined") return null;

  let fbq = window.fbq;
  if (!fbq) {
    fbq = function (...args) {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, args);
      else fbq.queue.push(args);
    };
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    window.fbq = fbq;
  }

  let script = document.querySelector(
    'script[data-meta-pixel-script="true"], script[src*="connect.facebook.net/en_US/fbevents.js"]',
  );
  if (script?.dataset.metaPixelFailed === "true") {
    script.remove();
    script = null;
  }

  if (!script) {
    script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    script.dataset.metaPixelScript = "true";
    script.onerror = () => {
      script.dataset.metaPixelFailed = "true";
      activePixelId = "";
      getPixelRuntimeState().lastPageViewKey = "";
      console.error("Could not load the Meta Pixel script.");
    };
    document.head.appendChild(script);
  }

  return fbq;
};

export const initializeMetaPixel = (pixelId) => {
  const validPixelId = typeof pixelId === "string" && /^\d+$/.test(pixelId.trim())
    ? pixelId.trim()
    : "";
  if (!validPixelId || typeof window === "undefined") {
    activePixelId = "";
    return false;
  }

  const fbq = ensureMetaPixel();
  if (!fbq) return false;

  const runtimeState = getPixelRuntimeState();
  if (!runtimeState.initializedPixelIds.has(validPixelId)) {
    const alreadyQueued = Array.isArray(fbq.queue)
      && fbq.queue.some((call) => call[0] === "init" && String(call[1]) === validPixelId);
    if (!alreadyQueued) fbq("init", validPixelId);
    runtimeState.initializedPixelIds.add(validPixelId);
  }
  activePixelId = validPixelId;
  window.dispatchEvent(new Event(META_PIXEL_READY_EVENT));
  return true;
};

export const onMetaPixelReady = (listener) => {
  if (typeof window === "undefined") return () => {};

  window.addEventListener(META_PIXEL_READY_EVENT, listener);
  if (activePixelId) listener();
  return () => window.removeEventListener(META_PIXEL_READY_EVENT, listener);
};

export const disableMetaPixel = () => {
  activePixelId = "";
  getPixelRuntimeState().lastPageViewKey = "";
};

export const trackMetaPageView = (route = "") => {
  if (!activePixelId || typeof window === "undefined" || !window.fbq) return false;

  const routeKey = route || `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const pageViewKey = `${activePixelId}:${routeKey}`;
  const runtimeState = getPixelRuntimeState();
  if (pageViewKey === runtimeState.lastPageViewKey) return false;

  window.fbq("trackSingle", activePixelId, "PageView");
  runtimeState.lastPageViewKey = pageViewKey;
  return true;
};

const buildMetaCommerceData = (items, value) => {
  const contents = Array.isArray(items)
    ? items.filter((item) =>
      item
      && typeof item.id === "string"
      && item.id
      && Number.isInteger(Number(item.quantity))
      && Number(item.quantity) > 0
      && Number.isFinite(Number(item.item_price))
      && Number(item.item_price) > 0
    ).map((item) => ({
      id: item.id,
      quantity: Number(item.quantity),
      item_price: Number(item.item_price),
    }))
    : [];
  const numericValue = Number(value);
  if (!contents.length || !Number.isFinite(numericValue) || numericValue <= 0) return null;

  return {
    value: numericValue,
    currency: "BDT",
    content_type: "product",
    content_ids: [...new Set(contents.map((item) => item.id))],
    contents,
    num_items: contents.reduce((count, item) => count + item.quantity, 0),
  };
};

const trackMetaCommerceEvent = (eventName, customData) => {
  if (!activePixelId || typeof window === "undefined" || !window.fbq || !customData) return false;
  window.fbq("trackSingle", activePixelId, eventName, customData);
  return true;
};

export const trackMetaViewContent = (product) => {
  const customData = buildMetaCommerceData(
    [{ id: product?.id, quantity: 1, item_price: product?.price }],
    product?.price,
  );
  if (!customData) return false;
  if (typeof product.name === "string" && product.name) customData.content_name = product.name;
  return trackMetaCommerceEvent("ViewContent", customData);
};

export const trackMetaAddToCart = (product, quantity) => {
  const itemQuantity = Number(quantity);
  const customData = buildMetaCommerceData(
    [{ id: product?.id, quantity: itemQuantity, item_price: product?.price }],
    Number(product?.price) * itemQuantity,
  );
  return trackMetaCommerceEvent("AddToCart", customData);
};

export const trackMetaInitiateCheckout = (items, value) => {
  const customData = buildMetaCommerceData(
    Array.isArray(items)
      ? items.map((item) => ({
        id: item?.product?.id,
        quantity: item?.quantity,
        item_price: item?.product?.price,
      }))
      : [],
    value,
  );
  return trackMetaCommerceEvent("InitiateCheckout", customData);
};

const getSessionAttribution = () => {
  try {
    const stored = sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    const value = stored ? JSON.parse(stored) : {};
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
};

const saveSessionAttribution = (attribution) => {
  try {
    sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(attribution));
  } catch {
    return;
  }
};

const readMetaCookie = (name) => {
  if (typeof document === "undefined") return "";
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));
  if (!cookie) return "";
  try {
    return decodeURIComponent(cookie.slice(name.length + 1));
  } catch {
    return "";
  }
};

const getFbclid = () => {
  if (typeof window === "undefined") return "";
  try {
    return new URLSearchParams(window.location.search).get("fbclid") || "";
  } catch {
    return "";
  }
};

const persistLandingAttribution = () => {
  const stored = getSessionAttribution();
  const fbp = readMetaCookie("_fbp") || stored.fbp || "";
  const cookieFbc = readMetaCookie("_fbc");
  const fbclid = getFbclid();
  const cachedFbcMatchesClick = typeof stored.fbc === "string" && stored.fbc.endsWith(`.${fbclid}`);
  const fbc = cookieFbc
    || (fbclid && !cachedFbcMatchesClick ? `fb.1.${Date.now()}.${fbclid}` : stored.fbc || "");
  if (fbp || fbc) saveSessionAttribution({ fbp, fbc });
};

persistLandingAttribution();

export const getMetaAttribution = () => {
  persistLandingAttribution();
  const stored = getSessionAttribution();
  return {
    fbp: readMetaCookie("_fbp") || stored.fbp || "",
    fbc: readMetaCookie("_fbc") || stored.fbc || "",
    userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
    eventSourceUrl: typeof window === "undefined" ? "" : window.location.href,
  };
};

const safeSessionStorageHas = (key) => {
  try {
    return sessionStorage.getItem(key) === "sent";
  } catch {
    return trackedPurchaseIds.has(key);
  }
};

const markSessionPurchaseSent = (key) => {
  trackedPurchaseIds.add(key);
  try {
    sessionStorage.setItem(key, "sent");
  } catch {
    return;
  }
};

export const trackMetaPurchase = (purchaseData, eventId) => {
  const orderStatus = purchaseData?.orderStatus || purchaseData?.status;
  const orderId = purchaseData?.orderId || purchaseData?.order_id;
  if (
    !activePixelId
    || typeof window === "undefined"
    || !window.fbq
    || !purchaseData
    || orderStatus !== "approved"
    || typeof orderId !== "string"
    || !orderId
    || typeof eventId !== "string"
    || !EVENT_ID_PATTERN.test(eventId)
  ) {
    return false;
  }

  const value = Number(purchaseData.value);
  const currency = typeof purchaseData.currency === "string"
    ? purchaseData.currency.toUpperCase()
    : "";
  if (!Number.isFinite(value) || value <= 0 || !/^[A-Z]{3}$/.test(currency)) return false;

  const storageKey = `${PURCHASE_STORAGE_PREFIX}${activePixelId}:${eventId}`;
  if (safeSessionStorageHas(storageKey)) return false;

  const contents = Array.isArray(purchaseData.contents)
    ? purchaseData.contents.filter((item) =>
      item
      && typeof item.id === "string"
      && Number.isInteger(item.quantity)
      && item.quantity > 0
      && Number.isFinite(Number(item.item_price))
      && Number(item.item_price) >= 0
    ).map((item) => ({
      id: item.id,
      quantity: item.quantity,
      item_price: Number(item.item_price),
    }))
    : [];
  const contentIds = Array.isArray(purchaseData.content_ids)
    ? purchaseData.content_ids.filter((id) => typeof id === "string" && id)
    : [];
  const numItems = Number(purchaseData.num_items);
  const customData = {
    value,
    currency,
    order_id: orderId,
    content_type: "product",
    ...(contentIds.length ? { content_ids: contentIds } : {}),
    ...(contents.length ? { contents } : {}),
    ...(Number.isInteger(numItems) && numItems > 0 ? { num_items: numItems } : {}),
  };

  window.fbq("trackSingle", activePixelId, "Purchase", customData, { eventID: eventId });
  markSessionPurchaseSent(storageKey);
  return true;
};

export const sendMetaCapiPurchase = async (submissionId) => {
  if (!supabase) throw new Error("Supabase is not configured.");
  if (typeof submissionId !== "string" || !EVENT_ID_PATTERN.test(submissionId)) {
    throw new Error("A valid order submission ID is required.");
  }

  const { data, error } = await supabase.functions.invoke("meta-capi", {
    body: { submissionId },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
};

export const notifyMetaPixelSettingsChanged = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("meta-pixel-config-updated"));
  }
};
