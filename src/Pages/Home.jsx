import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ProductImage from "../components/ProductImage";
import { useCart } from "../context/useCart";
import { trackMetaAddToCart } from "../utils/metaPixel";
import { isGadgetProduct, isWalletProduct } from "../utils/productTypes";
import { getProducts, loadProducts } from "../utils/products";
import { getHeroImages, loadHeroImages } from "../utils/siteSettings";

const heroSlides = [
  {
    image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=2000&q=85",
    alt: "Premium white T-shirt",
    eyebrow: "Premium Collection",
    title: "Style That Speaks For You.",
  },
  {
    image: "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=2000&q=85",
    alt: "Contemporary streetwear look",
    eyebrow: "Everyday Essentials",
    title: "Make Every Day Your Own.",
  },
  {
    image: "https://images.unsplash.com/photo-1551488831-00ddcb6c6bd3?auto=format&fit=crop&w=2000&q=85",
    alt: "A curated collection of clothing",
    eyebrow: "Made To Move",
    title: "Find Your New Favorite.",
  },
  {
    image: "https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=2000&q=85",
    alt: "Modern apparel from the collection",
    eyebrow: "Shoulder Slack",
    title: "Wear What Moves You.",
  },
];

const HomeProductCard = ({ product }) => {
  const { addToCart } = useCart();
  const [size, setSize] = useState("M");
  const [added, setAdded] = useState(false);
  const isShirt = product.type === "shirt";
  const oldPrice = Number(product.oldPrice);
  const hasDiscount = Number.isFinite(oldPrice) && oldPrice > Number(product.price);
  const outOfStock = Number(product.stock) === 0;

  const handleAddToCart = () => {
    addToCart(product, isShirt ? size : null);
    trackMetaAddToCart(product, 1);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  };

  return (
    <article className="group min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white transition duration-200 hover:-translate-y-1 hover:border-gray-300 hover:shadow-lg sm:rounded-2xl">
      <div className="relative overflow-hidden bg-gray-100">
        <ProductImage product={product} className="h-44 sm:h-56 lg:h-60" />
        <span className="absolute left-2 top-2 rounded-md bg-red-600 px-2 py-1 text-[10px] font-bold text-white sm:left-3 sm:top-3 sm:text-xs">
          {product.discount || (hasDiscount ? "SALE" : "NEW")}
        </span>
      </div>

      <div className="min-w-0 p-3 sm:p-4">
        <p className="mb-1 truncate text-[10px] font-semibold uppercase tracking-wide text-gray-500 sm:text-xs">
          {product.category || (isShirt ? "T-Shirts" : "Wallets")}
        </p>
        <Link
          to={`/product/${product.id}`}
          className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-gray-900 hover:text-red-600 sm:min-h-12 sm:text-base"
        >
          {product.name}
        </Link>

        <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
          <span className="text-lg font-extrabold text-red-600 sm:text-xl">৳{product.price}</span>
          {hasDiscount && (
            <span className="text-xs text-gray-400 line-through">৳{product.oldPrice}</span>
          )}
        </div>

        {isShirt && (
          <label className="mt-3 flex items-center gap-2 text-xs text-gray-600">
            Size
            <select
              value={size}
              onChange={(event) => setSize(event.target.value)}
              aria-label={`Size for ${product.name}`}
              className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-900"
            >
              {["S", "M", "L", "XL", "XXL"].map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
        )}

        <div className={`${isShirt ? "mt-3" : "mt-4"} grid grid-cols-2 gap-2`}>
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={outOfStock}
            className="rounded-lg border border-gray-300 px-2 py-2 text-xs font-semibold text-gray-900 transition hover:border-black hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            {outOfStock ? "Sold out" : added ? "Added" : "Add to cart"}
          </button>
          <Link
            to="/cod-from"
            state={{ product: isShirt ? { ...product, type: "shirt" } : product, size: isShirt ? size : null }}
            className="rounded-lg bg-black px-2 py-2 text-center text-xs font-semibold text-white transition hover:bg-red-600 sm:text-sm"
          >
            Buy now
          </Link>
        </div>
      </div>
    </article>
  );
};

const Home = () => {
  const [catalog, setCatalog] = useState(getProducts);
  const [heroImages, setHeroImages] = useState(getHeroImages);
  const [activeFilter, setActiveFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortOrder, setSortOrder] = useState("featured");
  const [activeSlide, setActiveSlide] = useState(0);
  const categoryFilters = [...new Set(
    catalog
      .map((product) => typeof product.category === "string" ? product.category.trim() : "")
      .filter((category) => category && !["shirt", "t-shirt", "t-shirts", "wallet", "wallets", "gadget", "gadgets"].includes(category.toLocaleLowerCase())),
  )].sort((first, second) => first.localeCompare(second));
  const filters = [
    { value: "all", label: "All products" },
    { value: "type:shirt", label: "T-Shirts" },
    { value: "type:wallet", label: "Wallets" },
    { value: "type:gadget", label: "Gadgets" },
    ...categoryFilters.map((category) => ({ value: `category:${category}`, label: category })),
  ];
  const search = searchTerm.trim().toLocaleLowerCase();
  const visibleProducts = catalog
    .filter((product) => {
      const matchesFilter = activeFilter === "all"
        || (activeFilter === "type:shirt" && product.type === "shirt")
        || (activeFilter === "type:wallet" && isWalletProduct(product))
        || (activeFilter === "type:gadget" && isGadgetProduct(product))
        || (activeFilter.startsWith("category:") && product.category === activeFilter.slice("category:".length));
      const matchesSearch = !search
        || [product.name, product.category, product.description]
          .some((value) => typeof value === "string" && value.toLocaleLowerCase().includes(search));
      return matchesFilter && matchesSearch;
    })
    .sort((first, second) => {
      if (sortOrder === "price-low") return Number(first.price) - Number(second.price);
      if (sortOrder === "price-high") return Number(second.price) - Number(first.price);
      return 0;
    });

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setActiveSlide((currentSlide) => (currentSlide + 1) % heroSlides.length);
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    let active = true;
    loadProducts()
      .then((products) => {
        if (active) setCatalog(products);
      })
      .catch((error) => console.error("Could not load products from Supabase:", error));

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadHeroImages()
      .then((images) => {
        if (active) setHeroImages(images);
      })
      .catch((error) => console.error("Could not load home hero images:", error));

    return () => {
      active = false;
    };
  }, []);

  const showSlide = (offset) => {
    setActiveSlide((currentSlide) => (currentSlide + offset + heroSlides.length) % heroSlides.length);
  };

  const currentSlide = { ...heroSlides[activeSlide], image: heroImages[activeSlide] };

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Hero Section */}
      <section className="relative isolate flex min-h-[120px] items-center overflow-hidden bg-black text-white sm:min-h-[560px]" aria-roledescription="carousel" aria-label="Featured collection">
        <img
          src={currentSlide.image}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 -z-30 h-full w-full scale-110 object-cover object-center blur-md"
        />
        <img
          key={currentSlide.image}
          src={currentSlide.image}
          alt={currentSlide.alt}
          className="absolute inset-0 -z-20 h-full w-full object-contain object-center sm:object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/45 to-black/10" />

        <div className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-6">
          <div key={currentSlide.title} className="max-w-2xl">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.25em] text-gray-300 sm:text-xl sm:tracking-[14px]">
              {currentSlide.eyebrow}
            </p>
            <h1 className="text-3xl font-extrabold leading-tight sm:text-5xl md:text-6xl">
              {currentSlide.title}
            </h1>
            
          </div>
        </div>

        <div className="absolute bottom-2 left-0 right-0 z-10 mx-auto max-w-7xl px-5 sm:bottom-6 sm:px-6">
          <Link
            to="/tshirt"
            className="inline-block rounded-lg bg-red-600 px-7 py-3 font-semibold transition hover:bg-red-700"
          >
            Shop T-Shirts
          </Link>
        </div>

        <button
          type="button"
          onClick={() => showSlide(-1)}
          aria-label="Previous slide"
          className="absolute left-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-black/30 text-2xl text-white transition hover:bg-black/60 sm:left-8"
        >
          &#8249;
        </button>
        <button
          type="button"
          onClick={() => showSlide(1)}
          aria-label="Next slide"
          className="absolute right-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-black/30 text-2xl text-white transition hover:bg-black/60 sm:right-8"
        >
          &#8250;
        </button>

        <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-3" role="group" aria-label="Choose slide">
          {heroSlides.map((slide, index) => (
            <button
              key={slide.image}
              type="button"
              onClick={() => setActiveSlide(index)}
              aria-label={`Go to slide ${index + 1}`}
              aria-current={activeSlide === index ? "true" : undefined}
              className={`h-2.5 rounded-full transition-all ${activeSlide === index ? "w-8 bg-white" : "w-2.5 bg-white/60 hover:bg-white"}`}
            />
          ))}
        </div>
      </section>


      <section className="border-b border-gray-200 bg-white px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-gray-900 sm:text-base">Shop by category</h2>
            <span className="text-xs text-gray-500">{catalog.length} items</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter products by category">
            {filters.map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => setActiveFilter(filter.value)}
                aria-pressed={activeFilter === filter.value}
                className={`shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                  activeFilter === filter.value
                    ? "border-red-600 bg-red-600 text-white"
                    : "border-gray-200 bg-gray-50 text-gray-700 hover:border-red-300 hover:text-red-600"
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="min-h-screen bg-gray-100 px-4 py-7 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-7xl">
          <div className="mb-5 flex flex-col gap-4 lg:mb-7 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-600">Shop Shoulder Slack</p>
              <h2 className="mt-1 text-2xl font-black text-gray-950 sm:text-3xl">All products</h2>
              <p className="mt-1 text-xs text-gray-500 sm:text-sm" aria-live="polite">
                Showing {visibleProducts.length} of {catalog.length} items
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_190px] lg:w-[520px]">
              <label className="sr-only" htmlFor="home-product-search">Search products</label>
              <input
                id="home-product-search"
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search products..."
                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
              <label className="sr-only" htmlFor="home-product-sort">Sort products</label>
              <select
                id="home-product-sort"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-red-500"
              >
                <option value="featured">Featured</option>
                <option value="price-low">Price: low to high</option>
                <option value="price-high">Price: high to low</option>
              </select>
            </div>
          </div>

          {visibleProducts.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              {visibleProducts.map((product) => (
                <HomeProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
              No products match your search. Try another category or search term.
            </p>
          )}
        </div>
      </section>

    </div>
  );
};

export default Home;