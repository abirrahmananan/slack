import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import ProductImage from "./ProductImage";
import ProductChoices from "./ProductChoices";
import { useCart } from "../context/useCart";
import { useState } from "react";
import { useProductChoices } from "../hooks/useProductChoices";

const Wallet = ({ product }) => {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { size, setSize, selectedOptions, setOption, choicesComplete } = useProductChoices(product);
  const [added, setAdded] = useState(false);
  const addItem = () => {
    addToCart(product, size || null, 1, selectedOptions);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  };

  return (
    <div className="w-full min-w-0 max-w-sm overflow-hidden rounded-xl bg-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-xl sm:rounded-2xl sm:hover:-translate-y-2 sm:hover:shadow-2xl">
      <ProductImage product={product} className="h-44 sm:h-60" />

      <div className="min-w-0 p-3 sm:p-5">
        <Link to={`/product/${product.id}`} className="mb-2 block break-words text-base font-bold text-gray-900 hover:text-red-600 sm:text-2xl">{product.name}</Link>
        <p className="mb-3 line-clamp-3 text-xs leading-4 text-gray-500 sm:mb-4 sm:line-clamp-none sm:text-sm sm:leading-6">{product.description}</p>
        <div className="mb-3 text-lg font-bold text-gray-900 sm:mb-5 sm:text-2xl">৳{product.price}</div>

        <ProductChoices
          product={product}
          size={size}
          selectedOptions={selectedOptions}
          onSizeChange={setSize}
          onOptionChange={setOption}
          className="mb-3 sm:mb-5"
        />
        <button
          type="button"
          onClick={addItem}
          disabled={!choicesComplete}
          className="mb-2 w-full rounded-lg border border-black px-2 py-2.5 text-sm font-semibold text-black transition hover:bg-gray-100 sm:rounded-xl sm:px-5 sm:py-3 sm:text-base"
        >
          {added ? "Added to Cart" : !choicesComplete ? "Choose options" : "Add to Cart"}
        </button>
        <button
          type="button"
          onClick={() => navigate(`/product/${product.id}`, { state: { product, size: size || null, selectedOptions, openCheckout: true } })}
          disabled={!choicesComplete}
          className="w-full rounded-lg bg-black px-2 py-2.5 text-sm font-semibold text-white transition duration-300 hover:bg-red-600 active:scale-95 sm:rounded-xl sm:px-5 sm:py-3 sm:text-base"
        >
          Order Now
        </button>
      </div>
    </div>
  );
};

export default Wallet;
