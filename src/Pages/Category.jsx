import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Tshirt from "../components/Tshirt";
import Wallet from "../components/Wallet";
import { getCategories, loadCategories } from "../utils/categories";
import { getProducts, loadProducts } from "../utils/products";

const Category = () => {
  const { slug } = useParams();
  const [categories, setCategories] = useState(getCategories);
  const [products, setProducts] = useState(getProducts);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([loadCategories(), loadProducts()])
      .then(([savedCategories, catalog]) => {
        if (!active) return;
        setCategories(savedCategories);
        setProducts(catalog);
        setError("");
      })
      .catch((loadError) => {
        if (active) setError(`Could not load this category: ${loadError.message}`);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const category = categories.find((item) => item.slug === slug);
  const categoryProducts = category
    ? products.filter((product) => [category.name, ...(category.aliases || [])]
      .some((name) => product.category?.trim().toLocaleLowerCase() === name.toLocaleLowerCase()))
    : [];

  return (
    <main className="min-h-screen bg-gray-50 px-5 py-12 md:px-8">
      <header className="mx-auto mb-10 max-w-7xl text-center">
        <p className="text-sm font-bold uppercase tracking-widest text-red-600">Collection</p>
        <h1 className="mt-2 text-4xl font-black text-gray-900 md:text-5xl">
          {category?.name || "Category"}
        </h1>
      </header>

      <div className="mx-auto max-w-7xl">
        {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">{error}</p>}
        {isLoading ? (
          <p className="text-center text-gray-500">Loading products...</p>
        ) : !error && !category ? (
          <p className="text-center text-gray-500">This category page could not be found.</p>
        ) : !error && categoryProducts.length === 0 ? (
          <p className="rounded-xl bg-white p-8 text-center text-gray-500">
            No products are in this category yet. Assign products to “{category.name}” in the admin product form.
          </p>
        ) : !error ? (
          <div className="grid grid-cols-2 justify-items-center gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {categoryProducts.map((product) => product.type === "shirt"
              ? <Tshirt key={product.id} product={product} />
              : <Wallet key={product.id} product={product} />)}
          </div>
        ) : null}
      </div>
    </main>
  );
};

export default Category;
