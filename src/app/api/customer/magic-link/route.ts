import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sendLoginLinkEmail } from "@/lib/email";
import { safeRedirect } from "@/lib/customerSession";

const schema = z.object({ email: z.string().trim().email().max(200), redirect: z.string().max(200).optional() });

/** "Email me a login link": works for new and existing customers (the account is created on first use). */
export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  const email = parsed.data.email.toLowerCase();

  const recent = await prisma.loginToken.count({
    where: { email, createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) } },
  });
  if (recent >= 3) {
    return NextResponse.json(
      { error: "We've already sent you a few links. Please check your inbox (and spam), or try again in 15 minutes." },
      { status: 429 }
    );
  }

  const token = randomBytes(32).toString("base64url");
  await prisma.loginToken.create({
    data: {
      email,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      redirect: safeRedirect(parsed.data.redirect),
      expiresAt: new Date(Date.now() + 20 * 60 * 1000),
    },
  });

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://samyabysamishtha.com").replace(/\/$/, "");
  const sent = await sendLoginLinkEmail(email, `${siteUrl}/account/magic?token=${token}`);
  if (!sent) return NextResponse.json({ error: "Could not send the email. Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
