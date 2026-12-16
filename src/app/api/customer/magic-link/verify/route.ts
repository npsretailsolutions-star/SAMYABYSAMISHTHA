import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { findOrCreateCustomer, setCustomerCookie } from "@/lib/customerSession";

/**
 * Called by the /account/magic page with a POST (not by the email link itself), so email scanners that open
 * links can't use up the one-time token.
 */
export async function POST(req: NextRequest) {
  const parsed = z.object({ token: z.string().min(20).max(100) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid link." }, { status: 400 });

  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
  const claim = await prisma.loginToken.updateMany({
    where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (claim.count !== 1) {
    return NextResponse.json(
      { error: "This login link has expired or was already used. Please request a new one." },
      { status: 400 }
    );
  }
  const row = await prisma.loginToken.findUniqueOrThrow({ where: { tokenHash } });
  const { customer, created } = await findOrCreateCustomer(row.email);

  const res = NextResponse.json({ ok: true, redirect: row.redirect, created });
  setCustomerCookie(res, customer);
  return res;
}
