import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "../context/useCart";
import { useProductChoices } from "../hooks/useProductChoices";
import ProductChoices from "./ProductChoices";

const ProductPurchaseOptions = ({ product }) => {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { size, setSize, selectedOptions, setOption, choicesComplete } = useProductChoices(product);
  const [added, setAdded] = useState(false);

  const handleAddToCart = () => {
    addToCart(product, size || null, 1, selectedOptions);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  };

  return (
    <>
      <ProductChoices
        product={product}
        size={size}
        selectedOptions={selectedOptions}
        onSizeChange={setSize}
        onOptionChange={setOption}
        className="mt-3"
      />
      <button
        type="button"
        onClick={handleAddToCart}
        disabled={!choicesComplete}
        className="mt-2 w-full rounded-lg border border-black px-2 py-2.5 text-sm font-bold text-black transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 sm:rounded-xl sm:px-5 sm:py-3 sm:text-base"
      >
        {added ? "Added to Cart" : !choicesComplete ? "Choose options" : "Add to Cart"}
      </button>
      <button
        type="button"
        onClick={() => navigate(`/product/${product.id}`, {
          state: { product, size: size || null, selectedOptions, openCheckout: true },
        })}
        disabled={!choicesComplete}
        className="mt-3 w-full rounded-lg bg-black px-2 py-2.5 text-sm font-bold text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50 sm:rounded-xl sm:px-5 sm:py-3 sm:text-base"
      >
        Order Now
      </button>
    </>
  );
};

export default ProductPurchaseOptions;
