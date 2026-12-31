import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import CodFrom from "./CodFrom";
import ProductMediaCarousel from "../components/ProductMediaCarousel";
import ProductChoices from "../components/ProductChoices";
import { useProductChoices } from "../hooks/useProductChoices";
import { MAX_CART_ITEM_QUANTITY } from "../context/cartState";
import { getCategories, getCategorySlug } from "../utils/categories";
import { onMetaPixelReady, trackMetaViewContent } from "../utils/metaPixel";
import { getProducts, loadProducts } from "../utils/products";
import { isCustomCategoryProductType } from "../utils/productTypes";

const ProductDetail = () => {
  const { productId } = useParams();
  const location = useLocation();
  const [product, setProduct] = useState(() =>
    location.state?.product?.id === productId
      ? location.state.product
      : getProducts().find((item) => item.id === productId),
  );
  const {
    size,
    setSize,
    selectedOptions,
    setOption,
    choicesComplete,
  } = useProductChoices(product, location.state?.size, location.state?.selectedOptions);
  const [quantity, setQuantity] = useState(1);
  const [showCheckout, setShowCheckout] = useState(Boolean(location.state?.openCheckout));
  const [checkoutAttempt, setCheckoutAttempt] = useState(() =>
    location.state?.openCheckout ? crypto.randomUUID() : "",
  );
  const checkoutRef = useRef(null);
  const trackedViewProductId = useRef("");

  useEffect(() => {
    let active = true;
    loadProducts()
      .then((catalog) => {
        if (active) setProduct(catalog.find((item) => item.id === productId));
      })
      .catch((error) => console.error("Could not load products from Supabase:", error));
    return () => {
      active = false;
    };
  }, [productId]);

  useEffect(() => {
    if (!product?.id || trackedViewProductId.current === product.id) return undefined;

    const trackViewContent = () => {
      if (trackedViewProductId.current !== product.id && trackMetaViewContent(product)) {
        trackedViewProductId.current = product.id;
      }
    };
    return onMetaPixelReady(trackViewContent);
  }, [product]);

  useEffect(() => {
    if (showCheckout) checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [showCheckout]);

  if (!product) {
    return (
      <main className="mx-auto min-h-[60vh] max-w-3xl px-5 py-20 text-center">
        <h1 className="text-2xl font-bold">Product not found</h1>
        <Link to="/" className="mt-5 inline-block font-semibold text-red-600">Back to shop</Link>
      </main>
    );
  }

  const isShirt = product.type === "shirt";
  const isCustomCategoryProduct = isCustomCategoryProductType(product.type);
  const productCategoryName = typeof product.category === "string" ? product.category.trim() : "";
  const normalizedProductCategoryName = productCategoryName.toLocaleLowerCase();
  const productCategoryPage = getCategories().find((category) =>
    [category.name, ...(category.aliases || [])]
      .some((name) => name.trim().toLocaleLowerCase() === normalizedProductCategoryName),
  );
  const productCategoryPath = `/category/${productCategoryPage?.slug || getCategorySlug(productCategoryName)}`;
  const openCheckout = () => {
    if (showCheckout) {
      checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setCheckoutAttempt(crypto.randomUUID());
    setShowCheckout(true);
  };

  return (
    <main className="min-h-screen bg-gray-50 px-5 py-10 sm:py-16">
      <div className="mx-auto max-w-6xl">
        <Link
          to={isShirt ? "/tshirt" : isCustomCategoryProduct ? productCategoryPath : "/wallet"}
          className="mb-6 inline-block text-sm font-semibold text-gray-600 hover:text-red-600"
        >
          ← Back to {isShirt ? "T-shirts" : isCustomCategoryProduct ? product.category : "wallets"}
        </Link>
        <div className="grid overflow-hidden rounded-2xl bg-white shadow-sm lg:grid-cols-2">
          <ProductMediaCarousel
            key={product.id}
            product={product}
            className="aspect-[4/5] sm:aspect-[16/10] lg:aspect-auto lg:h-[560px]"
          />
          <div className="p-6 sm:p-10">
            <p className="text-sm font-bold uppercase tracking-widest text-red-600">{product.category}</p>
            <h1 className="mt-3 text-3xl font-black text-gray-900 sm:text-4xl">{product.name}</h1>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-2xl font-extrabold text-red-600">৳{product.price}</span>
              {product.oldPrice > product.price && (
                <span className="text-gray-400 line-through">৳{product.oldPrice}</span>
              )}
            </div>
            <p className="mt-6 leading-7 text-gray-600">{product.description}</p>
            <ProductChoices
              product={product}
              size={size}
              selectedOptions={selectedOptions}
              onSizeChange={setSize}
              onOptionChange={setOption}
              className="mt-7"
            />
            <div className="mt-7 flex items-center gap-4">
              <label htmlFor="product-quantity" className="text-sm font-semibold">Quantity</label>
              <input
                id="product-quantity"
                type="number"
                min="1"
                max={Math.min(MAX_CART_ITEM_QUANTITY, Number(product.stock) || MAX_CART_ITEM_QUANTITY)}
                step="1"
                value={quantity}
                onChange={(event) => {
                  if (event.target.value === "") return;
                  const requestedQuantity = Number(event.target.value);
                  if (Number.isInteger(requestedQuantity)) {
                    setQuantity(Math.min(MAX_CART_ITEM_QUANTITY, Math.max(1, requestedQuantity)));
                  }
                }}
                className="w-20 rounded-lg border border-gray-300 px-3 py-2"
              />
            </div>
            <button
              type="button"
              onClick={openCheckout}
              disabled={Number(product.stock) === 0 || !choicesComplete}
              className="mt-8 w-full rounded-xl bg-red-600 px-5 py-3.5 font-bold text-white transition hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {Number(product.stock) === 0 ? "স্টক শেষ" : !choicesComplete ? "অপশন নির্বাচন করুন" : "এখনই কিনুন"}
            </button>
          </div>
        </div>
        {showCheckout && (
          <section ref={checkoutRef} aria-label="Cash on delivery checkout">
            <CodFrom
              key={checkoutAttempt}
              inlineCheckout={{
                product,
                size: size || null,
                selectedOptions,
                quantity,
                sessionKey: checkoutAttempt,
              }}
              onCancel={() => setShowCheckout(false)}
            />
          </section>
        )}
      </div>
    </main>
  );
};

export default ProductDetail;
