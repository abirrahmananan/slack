import { supabase } from "../lib/supabase";

const META_PIXEL_KEYS = ["meta_pixel_enabled", "meta_pixel_id"];
let initializedPixelId = "";
let activePixelId = "";

export const loadPublicMetaPixelSettings = async () => {
  if (!supabase) return { enabled: false, pixelId: "" };

  const { data, error } = await supabase
    .from("site_settings")
    .select("key,value")
    .in("key", META_PIXEL_KEYS);
  if (error) throw error;

  const settings = new Map(data.map(({ key, value }) => [key, value]));
  const pixelId = settings.get("meta_pixel_id") || "";
  return {
    enabled: settings.get("meta_pixel_enabled") === "true" && /^\d+$/.test(pixelId),
    pixelId,
  };
};

export const initializeMetaPixel = (pixelId) => {
  if (!pixelId || typeof window === "undefined") return;

  if (!window.fbq) {
    const fbq = function (...args) {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, args);
      else fbq.queue.push(args);
    };
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    window.fbq = fbq;

    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    script.onerror = () => console.error("Could not load the Meta Pixel script.");
    document.head.appendChild(script);
  }

  if (initializedPixelId !== pixelId) {
    window.fbq("init", pixelId);
    initializedPixelId = pixelId;
  }
  activePixelId = pixelId;
};

export const disableMetaPixel = () => {
  activePixelId = "";
};

export const trackMetaPageView = () => {
  if (activePixelId && typeof window !== "undefined" && window.fbq) window.fbq("track", "PageView");
};

const readMetaCookie = (name) => {
  if (typeof document === "undefined") return "";
  const cookie = document.cookie
    .split("; ")
    .find((item) => item.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : "";
};

export const getMetaAttribution = () => ({
  fbp: readMetaCookie("_fbp"),
  fbc: readMetaCookie("_fbc"),
  userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
  eventSourceUrl: typeof window === "undefined"
    ? ""
    : `${window.location.origin}/cod-from`,
});

export const sendMetaCapiPurchase = async (submissionId) => {
  if (!supabase) throw new Error("Supabase is not configured.");

  const { data, error } = await supabase.functions.invoke("meta-capi", {
    body: {
      submissionId,
      eventId: submissionId,
    },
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
