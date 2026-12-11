import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import logo from "../assets/logo.webp";
import { useCart } from "../context/useCart";
import { CATEGORIES_CHANGED_EVENT } from "../utils/categories";
import {
  getNavbarPages,
  loadNavbarConfiguration,
  NAVBAR_SETTINGS_CHANGED_EVENT,
} from "../utils/navigation";

const NavigationLinks = ({ pages, itemCount, vertical = false, onNavigate }) => (
  <div className={vertical ? "flex flex-col gap-4" : "flex w-max min-w-full items-center justify-end gap-6"}>
    {pages.filter((page) => page.visible).map((page) => (
      <Link
        key={page.id}
        to={page.path}
        onClick={onNavigate}
        aria-label={page.id === "cart" ? `Cart, ${itemCount} items` : undefined}
        className={page.id === "cart"
          ? "flex shrink-0 items-center rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-800 transition hover:border-red-600 hover:text-red-600"
          : "shrink-0 whitespace-nowrap font-medium text-gray-700 transition hover:text-black"}
      >
        {page.label}
        {page.id === "cart" && (
          <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs text-white">
            {itemCount}
          </span>
        )}
      </Link>
    ))}
  </div>
);

const Navbar = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pages, setPages] = useState(getNavbarPages);
  const { itemCount } = useCart();

  useEffect(() => {
    let active = true;
    const refreshPages = () => {
      loadNavbarConfiguration()
        .then(({ pages: savedPages }) => {
          if (active) setPages(savedPages);
        })
        .catch((error) => console.error("Could not load navbar pages:", error));
    };

    refreshPages();
    window.addEventListener(CATEGORIES_CHANGED_EVENT, refreshPages);
    window.addEventListener(NAVBAR_SETTINGS_CHANGED_EVENT, refreshPages);
    return () => {
      active = false;
      window.removeEventListener(CATEGORIES_CHANGED_EVENT, refreshPages);
      window.removeEventListener(NAVBAR_SETTINGS_CHANGED_EVENT, refreshPages);
    };
  }, []);

  return (
    <nav className="w-full bg-white border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Main Navbar */}
        <div className="h-20 flex items-center justify-between">

          {/* Logo + Brand */}
          <Link to="/" className="flex items-center gap-3">
            <img
              src={logo}
              alt="Shoulder Slack"
              className="w-12 h-12 object-contain"
            />

            <h1 className="text-xl font-bold text-black sm:text-2xl">
              Shoulder <span className="text-red-600">Slack</span>
            </h1>
          </Link>

          {/* Desktop Menu */}
          <div className="hidden min-w-0 flex-1 justify-end md:flex">
            <div className="max-w-full overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
              <NavigationLinks pages={pages} itemCount={itemCount} />
            </div>
          </div>

          {/* Mobile Button */}
          <button
            type="button"
            onClick={() => setMenuOpen((isOpen) => !isOpen)}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="md:hidden text-2xl text-black"
          >
            {menuOpen ? "✕" : "☰"}
          </button>
        </div>

        {/* Mobile Menu */}
        {menuOpen && (
          <div id="mobile-navigation" className="max-h-[70vh] overflow-y-auto border-t border-gray-200 py-4 md:hidden">
            <NavigationLinks
              pages={pages}
              itemCount={itemCount}
              vertical
              onNavigate={() => setMenuOpen(false)}
            />
          </div>
        )}

      </div>
    </nav>
  );
};

export default Navbar;