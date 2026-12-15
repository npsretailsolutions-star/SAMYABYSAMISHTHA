"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Menu, Search, ShoppingBag, Heart, User, X } from "lucide-react";
import { useCart } from "@/components/CartProvider";
import { useWishlist } from "@/components/WishlistProvider";
import { useCustomer } from "@/components/CustomerProvider";
import CartDrawer from "@/components/CartDrawer";
import SearchOverlay from "@/components/SearchOverlay";

type NavCategory = { name: string; slug: string };

export default function Header({ categories, christmas = false }: { categories: NavCategory[]; christmas?: boolean }) {
  const NAV_LINKS = [
    { label: "Home", href: "/" },
    ...categories.map((c) => ({ label: c.name, href: `/shop/${c.slug}` })),
    { label: "Build Your Gift", href: "/build-your-gift" },
  ];
  const { count, openCart } = useCart();
  const { count: wishlistCount } = useWishlist();
  const { customer } = useCustomer();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-brand-teal/10 bg-brand-cream/95 backdrop-blur">
        <div className="container-px mx-auto flex h-16 sm:h-20 items-center justify-between">
          <button
            className="lg:hidden p-2 -ml-2 text-brand-teal"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={24} />
          </button>

          <Link href="/" className="relative flex items-center gap-2">
            <Image
              src="/images/logo.svg"
              alt="Samya By Samishtha"
              width={180}
              height={72}
              className="h-14 sm:h-16 w-auto object-contain"
              priority
            />
            {christmas && <SantaHat className="absolute -top-1 left-[8%] h-6 w-6 sm:h-7 sm:w-7 -rotate-[18deg]" />}
          </Link>

          <nav className="hidden lg:flex items-center gap-8">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm font-medium uppercase tracking-wide text-brand-teal hover:text-brand-gold-dark transition-colors"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-0.5 sm:gap-2">
            <button
              onClick={() => setSearchOpen(true)}
              className="p-2 text-brand-teal hover:text-brand-gold-dark"
              aria-label="Search products"
            >
              <Search size={20} />
            </button>
            <Link
              href={customer ? "/account" : "/account/login"}
              className="p-2 text-brand-teal hover:text-brand-gold-dark"
              aria-label={customer ? "My account" : "Login"}
            >
              <User size={20} />
            </Link>
            <Link
              href="/wishlist"
              className="relative p-2 text-brand-teal hover:text-brand-gold-dark"
              aria-label="Open wishlist"
            >
              <Heart size={20} />
              {wishlistCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-gold text-[10px] font-bold text-brand-teal-dark">
                  {wishlistCount}
                </span>
              )}
            </Link>
            <button
              onClick={openCart}
              className="relative p-2 text-brand-teal hover:text-brand-gold-dark"
              aria-label="Open cart"
            >
              <ShoppingBag size={22} />
              {count > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-gold text-[10px] font-bold text-brand-teal-dark">
                  {count}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute left-0 top-0 h-full w-72 bg-brand-cream shadow-xl p-6 flex flex-col">
            <div className="flex items-center justify-between mb-8">
              <Image
                src="/images/logo.svg"
                alt="Samya By Samishtha"
                width={150}
                height={60}
                className="h-12 w-auto object-contain"
              />
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="p-1 text-brand-teal"
              >
                <X size={22} />
              </button>
            </div>
            <nav className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="py-3 text-base font-medium uppercase tracking-wide text-brand-teal border-b border-brand-teal/10"
                >
                  {link.label}
                </Link>
              ))}
              <Link
                href="/shop"
                onClick={() => setMobileOpen(false)}
                className="py-3 text-base font-medium uppercase tracking-wide text-brand-gold-dark"
              >
                Shop All
              </Link>
              <Link
                href="/wishlist"
                onClick={() => setMobileOpen(false)}
                className="py-3 text-base font-medium uppercase tracking-wide text-brand-teal"
              >
                Wishlist
              </Link>
              <Link
                href={customer ? "/account" : "/account/login"}
                onClick={() => setMobileOpen(false)}
                className="py-3 text-base font-medium uppercase tracking-wide text-brand-teal"
              >
                {customer ? "My Account" : "Login"}
              </Link>
            </nav>
          </div>
        </div>
      )}

      {searchOpen && <SearchOverlay onClose={() => setSearchOpen(false)} />}

      <CartDrawer />
    </>
  );
}

/** Small Santa hat drawn over the logo while the Christmas theme is on. */
function SantaHat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <path d="M8 46 C14 22 30 8 48 12 C44 20 46 30 54 40 Z" fill="#b3122e" />
      <path d="M20 22 C28 14 38 11 48 12 C44 16 42 20 42 24 C34 20 27 20 20 22 Z" fill="#d62d47" opacity="0.6" />
      <rect x="4" y="42" width="54" height="11" rx="5.5" fill="#fffaf0" />
      <circle cx="54" cy="40" r="6" fill="#fffaf0" />
    </svg>
  );
}
