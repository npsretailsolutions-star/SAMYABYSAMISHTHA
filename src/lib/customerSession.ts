import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signCustomerToken, CUSTOMER_COOKIE } from "@/lib/auth";

/** Log the customer in: sets the same 30-day session cookie as the password login. */
export function setCustomerCookie(res: NextResponse, c: { id: string; email: string; name: string }) {
  res.cookies.set(CUSTOMER_COOKIE, signCustomerToken({ id: c.id, email: c.email, name: c.name }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

/**
 * Existing customer by email, or a new account for Google / email-link sign-up. New accounts get a random password
 * (they can set their own via "Forgot password") and an empty phone, filled in at their first checkout.
 */
export async function findOrCreateCustomer(email: string, name?: string | null) {
  const e = email.trim().toLowerCase();
  const existing = await prisma.customer.findUnique({ where: { email: e } });
  if (existing) return { customer: existing, created: false };
  const fallbackName = e.split("@")[0].replace(/[._\-0-9]+/g, " ").trim() || "Customer";
  const customer = await prisma.customer.create({
    data: {
      email: e,
      name: (name || "").trim() || fallbackName.replace(/\b\w/g, (m) => m.toUpperCase()),
      phone: "",
      password: await bcrypt.hash(randomBytes(24).toString("hex"), 10),
    },
  });
  return { customer, created: true };
}

/** Only allow redirects to our own pages. */
export function safeRedirect(path: string | null | undefined) {
  return path && path.startsWith("/") && !path.startsWith("//") ? path.slice(0, 200) : "/";
}
