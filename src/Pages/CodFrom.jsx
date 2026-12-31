
import React, { useEffect, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import ProductChoices from "../components/ProductChoices";
import { submitOrderForReview } from "../utils/orders";
import {
  getMetaAttribution,
  onMetaPixelReady,
  trackMetaInitiateCheckout,
} from "../utils/metaPixel";
import { useCart } from "../context/useCart";
import { MAX_CART_ITEM_QUANTITY } from "../context/cartState";
import { getProductChoiceKey, hasCompleteProductChoices } from "../utils/productOptions";

const CodFrom = ({ inlineCheckout, onCancel }) => {
  const location = useLocation();
  const { clearCart } = useCart();
  const turnstileContainer = useRef(null);
  const turnstileWidgetId = useRef(null);
  const checkoutEventSent = useRef(false);
  const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const checkoutState = inlineCheckout || location.state || {};
  const selectedProduct = checkoutState.product;
  const [items, setItems] = useState(() => {
    if (Array.isArray(checkoutState.items) && checkoutState.items.length) {
      return checkoutState.items;
    }
    return selectedProduct?.id
      ? [{
        key: getProductChoiceKey(
          selectedProduct.id,
          checkoutState.size,
          checkoutState.selectedOptions,
        ),
        product: selectedProduct,
        size: checkoutState.size || null,
        selectedOptions: checkoutState.selectedOptions || {},
        quantity: checkoutState.quantity || 1,
      }]
      : [];
  });
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileError, setTurnstileError] = useState("");
  const [idempotencyKey] = useState(() => {
    const storageKey = "shoulder-slack-order-idempotency";
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      const checkoutKey = inlineCheckout?.sessionKey || location.key;
      if (saved?.locationKey === checkoutKey && typeof saved.key === "string") {
        return saved.key;
      }
      const key = crypto.randomUUID();
      sessionStorage.setItem(storageKey, JSON.stringify({ locationKey: checkoutKey, key }));
      return key;
    } catch {
      return crypto.randomUUID();
    }
  });
  const isCartCheckout = Boolean(checkoutState.fromCart);

  useEffect(() => {
    if (!turnstileSiteKey) return undefined;

    let active = true;
    const renderTurnstile = () => {
      if (!active || !turnstileContainer.current || turnstileWidgetId.current) return;
      turnstileWidgetId.current = window.turnstile.render(turnstileContainer.current, {
        sitekey: turnstileSiteKey,
        callback: (token) => {
          setTurnstileToken(token);
          setTurnstileError("");
        },
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => {
          setTurnstileToken("");
          setTurnstileError("মানব যাচাইকরণ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।");
        },
      });
      setTurnstileReady(true);
    };

    if (window.turnstile) {
      renderTurnstile();
    } else {
      let script = document.querySelector('script[data-order-turnstile="true"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.orderTurnstile = "true";
        document.head.appendChild(script);
      }
      script.addEventListener("load", renderTurnstile);
      script.addEventListener("error", () => {
        if (active) setTurnstileError("মানব যাচাইকরণ চালু করা যায়নি। পৃষ্ঠাটি রিফ্রেশ করে আবার চেষ্টা করুন।");
      });
    }

    return () => {
      active = false;
      if (turnstileWidgetId.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetId.current);
      }
      turnstileWidgetId.current = null;
    };
  }, [turnstileSiteKey]);

  useEffect(() => {
    if (
      !items.length
      || items.some((item) => typeof item?.product?.id !== "string")
      || checkoutEventSent.current
    ) return undefined;

    const checkoutSubtotal = items.reduce(
      (sum, item) => sum + Number(item.product.price) * item.quantity,
      0,
    );
    const checkoutDelivery = Math.max(...items.map((item) =>
      Number.isFinite(Number(item.product.deliveryCharge))
        ? Math.max(0, Number(item.product.deliveryCharge))
        : 60
    ));
    const checkoutTotal = checkoutSubtotal + checkoutDelivery;
    const trackCheckout = () => {
      if (!checkoutEventSent.current && trackMetaInitiateCheckout(items, checkoutTotal)) {
        checkoutEventSent.current = true;
      }
    };
    return onMetaPixelReady(trackCheckout);
  }, [items]);

  if (!items.length || items.some((item) => typeof item?.product?.id !== "string")) {
    return <Navigate to="/cart" replace />;
  }

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const deliveryCharge = items.length
    ? Math.max(...items.map((item) => Number.isFinite(Number(item.product.deliveryCharge))
      ? Math.max(0, Number(item.product.deliveryCharge))
      : 60))
    : 0;
  const total = subtotal + deliveryCharge;

  const handleSubmit = async (e) => {
    e.preventDefault();

    const form = e.currentTarget;
    const formData = new FormData(form);
    setOrderError("");
    if (!turnstileSiteKey) {
      setOrderError("নিরাপদ চেকআউট চালু করা নেই। অনুগ্রহ করে স্টোরের সাথে যোগাযোগ করুন।");
      return;
    }
    if (!turnstileToken) {
      setOrderError("অর্ডার জমা দেওয়ার আগে মানব যাচাইকরণ সম্পন্ন করুন।");
      return;
    }
    if (items.some((item) => !hasCompleteProductChoices(item.product, item.size, item.selectedOptions))) {
      setOrderError("প্রতিটি পণ্যের জন্য সব অপশন নির্বাচন করুন।");
      return;
    }
    setIsSubmitting(true);
    try {
      const submission = await submitOrderForReview({
        customerName: formData.get("customerName"),
        phone: formData.get("phone"),
        address: formData.get("address"),
        items: items.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          size: item.size || null,
          selectedOptions: item.selectedOptions || {},
        })),
        turnstileToken,
        honeypot: formData.get("website"),
        idempotencyKey,
        attribution: getMetaAttribution(),
      });
      if (
        !submission?.submissionId
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submission.eventId || "")
        || !["pending_review", "approved"].includes(submission.status)
      ) {
        throw new Error("This checkout was already rejected or did not return a valid order confirmation.");
      }
      if (isCartCheckout) clearCart();
      form.reset();
      setTurnstileToken("");
      if (turnstileWidgetId.current) window.turnstile.reset(turnstileWidgetId.current);
      setOrderSuccess(true);
    } catch (error) {
      setOrderError(`আপনার অর্ডার জমা দেওয়া যায়নি: ${error.message}`);
      setTurnstileToken("");
      if (turnstileWidgetId.current) window.turnstile.reset(turnstileWidgetId.current);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={inlineCheckout ? "mt-10 scroll-mt-24" : "min-h-screen bg-gray-50 px-4 py-10 sm:py-14"}>

      <div className="mx-auto max-w-6xl">

        {inlineCheckout && (
          <button
            type="button"
            onClick={onCancel}
            className="mb-5 text-sm font-semibold text-gray-600 hover:text-red-600"
          >
            ← Back to product
          </button>
        )}

        {/* শিরোনাম */}
        <div className="mb-8 max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-red-600">
            ক্যাশ অন ডেলিভারি
          </p>

          <h1 className="mt-2 text-3xl font-bold text-gray-900 sm:text-4xl">
            অর্ডার সম্পন্ন করুন
          </h1>

          <p className="mt-2 text-gray-600">
            আপনার ডেলিভারির তথ্য প্রদান করুন এবং অর্ডারটি যাচাই করুন।
          </p>
        </div>

        {orderSuccess && (
          <div role="status" aria-live="polite" className="mb-6 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">
            আপনার অর্ডারের অনুরোধ গ্রহণ করা হয়েছে। অর্ডার নিশ্চিত করার আগে আমরা আপনার তথ্য যাচাই করে আপনার সাথে যোগাযোগ করব।
          </div>
        )}
        {orderError && (
          <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            {orderError}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2"
        >

          {/* গ্রাহকের তথ্য */}
          <div className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">

            <h2 className="mb-6 text-lg font-bold text-gray-900">
              গ্রাহকের তথ্য
            </h2>

            {/* নাম */}
            <div className="mb-5">
              <label htmlFor="customer-name" className="mb-2 block text-sm font-medium text-gray-700">
                সম্পূর্ণ নাম
              </label>

              <input
                id="customer-name"
                type="text"
                name="customerName"
                placeholder="আপনার সম্পূর্ণ নাম লিখুন"
                required
                className="w-full rounded-lg border border-gray-300 px-3.5 py-3 outline-none transition focus:border-red-600 focus:ring-2 focus:ring-red-100"
              />
            </div>

            {/* মোবাইল নম্বর */}
            <div className="mb-5">
              <label htmlFor="customer-phone" className="mb-2 block text-sm font-medium text-gray-700">
                মোবাইল নম্বর
              </label>

              <input
                id="customer-phone"
                type="tel"
                name="phone"
                placeholder="01XXXXXXXXX"
                required
                className="w-full rounded-lg border border-gray-300 px-3.5 py-3 outline-none transition focus:border-red-600 focus:ring-2 focus:ring-red-100"
              />
            </div>

            {/* ঠিকানা */}
            <div className="mb-5">
              <label htmlFor="customer-address" className="mb-2 block text-sm font-medium text-gray-700">
                সম্পূর্ণ ঠিকানা
              </label>

              <textarea
                id="customer-address"
                name="address"
                rows="4"
                placeholder="বাড়ি নম্বর, রোড নম্বর, এলাকা..."
                required
                className="w-full resize-none rounded-lg border border-gray-300 px-3.5 py-3 outline-none transition focus:border-red-600 focus:ring-2 focus:ring-red-100"
              />
            </div>

            <div
              aria-hidden="true"
              className="absolute -left-[10000px] h-px w-px overflow-hidden"
            >
              <label htmlFor="website">এই ঘরটি খালি রাখুন</label>
              <input id="website" type="text" name="website" tabIndex="-1" autoComplete="off" />
            </div>

          </div>

          {/* অর্ডারের বিবরণ */}
          <div className="h-fit rounded-xl border border-gray-200 bg-white p-5 sm:p-6">

            <h2 className="mb-6 text-lg font-bold text-gray-900">
              অর্ডারের বিবরণ
            </h2>

            {items.map((item) => (
              <div key={item.key} className="flex gap-4 border-b border-gray-200 py-5">
                <img
                  src={item.product.image}
                  alt={item.product.name}
                  className="h-20 w-20 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-gray-900">{item.product.name}</h3>
                  <p className="mt-1 text-sm text-gray-500">প্রতি পিস ৳{item.product.price}</p>
                  <ProductChoices
                    product={item.product}
                    size={item.size}
                    selectedOptions={item.selectedOptions || {}}
                    onSizeChange={(size) => setItems((currentItems) => currentItems.map((currentItem) =>
                      currentItem.key === item.key ? { ...currentItem, size: size || null } : currentItem))}
                    onOptionChange={(name, value) => setItems((currentItems) => currentItems.map((currentItem) =>
                      currentItem.key === item.key
                        ? { ...currentItem, selectedOptions: { ...(currentItem.selectedOptions || {}), [name]: value } }
                        : currentItem))}
                    className="mt-3"
                  />
                  <div className="mt-3 flex items-center gap-3">
                    <span className="text-sm font-semibold text-gray-700">পরিমাণ</span>
                    <button
                      type="button"
                      onClick={() => setItems((currentItems) => currentItems.map((currentItem) =>
                        currentItem.key === item.key
                          ? { ...currentItem, quantity: Math.max(1, currentItem.quantity - 1) }
                          : currentItem))}
                      aria-label={`${item.product.name} এর পরিমাণ কমান`}
                      className="h-8 w-8 rounded-md border border-gray-300 text-lg hover:bg-gray-100"
                    >
                      -
                    </button>
                    <span className="w-6 text-center font-bold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => setItems((currentItems) => currentItems.map((currentItem) =>
                        currentItem.key === item.key
                          ? { ...currentItem, quantity: Math.min(MAX_CART_ITEM_QUANTITY, currentItem.quantity + 1) }
                          : currentItem))}
                      aria-label={`${item.product.name} এর পরিমাণ বাড়ান`}
                      className="h-8 w-8 rounded-md border border-gray-300 text-lg hover:bg-gray-100"
                    >
                      +
                    </button>
                  </div>
                </div>
                <span className="font-semibold text-gray-900">৳{item.product.price * item.quantity}</span>
              </div>
            ))}

            {/* মূল্য বিবরণ */}
            <div className="space-y-3 border-b border-gray-200 py-5">

              <div className="flex justify-between text-gray-600">
                <span>পণ্যের মোট মূল্য</span>
                <span>৳{subtotal}</span>
              </div>

              <div className="flex justify-between text-gray-600">
                <span>ডেলিভারি চার্জ</span>
                <span>৳{deliveryCharge}</span>
              </div>

            </div>

            {/* সর্বমোট */}
            <div className="flex justify-between py-5 text-xl font-bold">
              <span>সর্বমোট</span>
              <span>৳{total}</span>
            </div>

            {/* ক্যাশ অন ডেলিভারি */}
            <div className="mb-5 rounded-lg border border-gray-200 bg-gray-50 p-4">
              <p className="font-semibold text-gray-900">
                ক্যাশ অন ডেলিভারি
              </p>

              <p className="mt-1 text-sm text-gray-500">
                পণ্য হাতে পাওয়ার পর মূল্য পরিশোধ করুন।
              </p>
            </div>

            {turnstileSiteKey ? (
              <div className="mb-5">
                <div ref={turnstileContainer} />
                {turnstileError && <p role="alert" className="mt-2 text-sm text-red-600">{turnstileError}</p>}
              </div>
            ) : (
              <p role="alert" className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                বট প্রতিরোধ ব্যবস্থা (Cloudflare Turnstile) চালু করা হয়নি। তাই চেকআউট সাময়িকভাবে বন্ধ রয়েছে। স্বয়ংক্রিয় ভুয়া অর্ডার প্রতিরোধে এই যাচাইকরণ প্রয়োজন। অর্ডার সম্পন্ন করতে অনুগ্রহ করে স্টোরের মালিকের সাথে যোগাযোগ করুন।
              </p>
            )}

            {/* অর্ডার জমা দিন */}
            <button
              type="submit"
              disabled={orderSuccess || isSubmitting || !turnstileReady || !turnstileToken}
              className="w-full rounded-lg bg-red-600 px-5 py-3.5 text-base font-semibold text-white transition hover:bg-red-700 disabled:cursor-default disabled:bg-green-700"
            >
              {isSubmitting ? "যাচাইয়ের জন্য জমা দেওয়া হচ্ছে..." : orderSuccess ? "অর্ডারের অনুরোধ জমা হয়েছে" : `অর্ডার নিশ্চিত করুন — ৳${total}`}
            </button>

          </div>

        </form>

      </div>
    </div>
  );
};

export default CodFrom;
