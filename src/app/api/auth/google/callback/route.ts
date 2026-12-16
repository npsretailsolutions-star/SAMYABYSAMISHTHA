import { NextRequest, NextResponse } from "next/server";
import { findOrCreateCustomer, safeRedirect, setCustomerCookie } from "@/lib/customerSession";

/** Google sends the customer back here; we read their verified email and log them in (or create the account). */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const fail = (reason: string) => NextResponse.redirect(`${origin}/account/login?error=${encodeURIComponent(reason)}`);

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (!code || !state || state !== req.cookies.get("sbs_google_state")?.value) return fail("google");

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim().replace(/^["']|["']$/g, "");
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim().replace(/^["']|["']$/g, "");
  if (!clientId || !clientSecret) return fail("google");

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(8000),
    });
    const tokens = (await tokenRes.json()) as { id_token?: string };
    if (!tokenRes.ok || !tokens.id_token) return fail("google");

    // The id_token came straight from Google over HTTPS, so its claims can be read directly.
    const payload = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString("utf8")) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
      aud?: string;
    };
    if (!payload.email || !payload.email_verified || payload.aud !== clientId) return fail("google");

    const { customer } = await findOrCreateCustomer(payload.email, payload.name);
    const res = NextResponse.redirect(`${origin}${safeRedirect(req.cookies.get("sbs_google_redirect")?.value)}`);
    setCustomerCookie(res, customer);
    res.cookies.delete("sbs_google_state");
    res.cookies.delete("sbs_google_redirect");
    return res;
  } catch (e) {
    console.error("Google login failed", e);
    return fail("google");
  }
}
