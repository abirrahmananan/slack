import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "../context/useCart";

const ProductPurchaseOptions = ({ product }) => {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const [added, setAdded] = useState(false);

  const handleAddToCart = () => {
    addToCart(product);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleAddToCart}
        className="mt-2 w-full rounded-lg border border-black px-2 py-2.5 text-sm font-bold text-black transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 sm:rounded-xl sm:px-5 sm:py-3 sm:text-base"
      >
        {added ? "Added to Cart" : "Add to Cart"}
      </button>
      <button
        type="button"
        onClick={() => navigate(`/product/${product.id}`, {
          state: { product, openCheckout: true },
        })}
        className="mt-3 w-full rounded-lg bg-black px-2 py-2.5 text-sm font-bold text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50 sm:rounded-xl sm:px-5 sm:py-3 sm:text-base"
      >
        Order Now
      </button>
    </>
  );
};

export default ProductPurchaseOptions;
