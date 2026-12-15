import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { CHRISTMAS_SETTING_KEY } from "@/lib/festive";

const schema = z.object({ key: z.literal(CHRISTMAS_SETTING_KEY), value: z.enum(["on", "off"]) });

/** Admin on/off switches stored in SiteSetting (currently only the Christmas theme). */
export async function POST(req: NextRequest) {
  if (!getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });
  await prisma.siteSetting.upsert({
    where: { key: parsed.data.key },
    create: parsed.data,
    update: { value: parsed.data.value },
  });
  return NextResponse.json({ ok: true });
}
