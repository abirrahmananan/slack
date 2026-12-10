import { useEffect, useState } from "react";
import ProductImage from "./ProductImage";

const ProductMediaCarousel = ({ product, className }) => {
  const [activeMedia, setActiveMedia] = useState("image");

  useEffect(() => {
    if (!product.video) return undefined;

    const timerId = window.setTimeout(() => setActiveMedia("video"), 3500);
    return () => window.clearTimeout(timerId);
  }, [product.video]);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl bg-gray-100 shadow-sm ${className}`}>
      <div
        aria-hidden={activeMedia !== "image"}
        inert={activeMedia !== "image"}
        className={`absolute inset-0 transition-opacity duration-500 ${
          activeMedia === "image" ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <ProductImage product={product} className="h-full" imageFit="object-contain" />
      </div>

      {product.video && (
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${
            activeMedia === "video" ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          {activeMedia === "video" && (
            <video
              src={product.video}
              autoPlay
              muted
              controls
              playsInline
              preload="metadata"
              aria-label={`${product.name} product video`}
              className="h-full w-full bg-black object-contain"
            >
              Your browser does not support video playback.
            </video>
          )}
        </div>
      )}

      {product.video && (
        <div
          role="group"
          aria-label="Product media"
          className="absolute right-3 top-3 z-10 flex rounded-full bg-white/90 p-1 shadow"
        >
          <button
            type="button"
            onClick={() => setActiveMedia("image")}
            aria-label="Show product image"
            aria-pressed={activeMedia === "image"}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              activeMedia === "image" ? "bg-black" : "hover:bg-gray-200"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${activeMedia === "image" ? "bg-white" : "bg-gray-500"}`} />
          </button>
          <button
            type="button"
            onClick={() => setActiveMedia("video")}
            aria-label="Show product video"
            aria-pressed={activeMedia === "video"}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              activeMedia === "video" ? "bg-black" : "hover:bg-gray-200"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${activeMedia === "video" ? "bg-white" : "bg-gray-500"}`} />
          </button>
        </div>
      )}
    </div>
  );
};

export default ProductMediaCarousel;
