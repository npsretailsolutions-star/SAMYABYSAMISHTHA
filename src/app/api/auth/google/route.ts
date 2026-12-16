import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { safeRedirect } from "@/lib/customerSession";

/** Starts "Continue with Google" (needs env GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET). */
export async function GET(req: NextRequest) {
  // Trim + strip quotes: a stray space/newline/quote pasted into Vercel makes Google answer "invalid_client".
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim().replace(/^["']|["']$/g, "");
  const origin = req.nextUrl.origin;
  if (!clientId) return NextResponse.redirect(`${origin}/account/login`);

  const state = randomBytes(16).toString("hex");
  const redirect = safeRedirect(req.nextUrl.searchParams.get("redirect"));
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");

  const res = NextResponse.redirect(url.toString());
  const cookie = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 600 };
  res.cookies.set("sbs_google_state", state, cookie);
  res.cookies.set("sbs_google_redirect", redirect, cookie);
  return res;
}
