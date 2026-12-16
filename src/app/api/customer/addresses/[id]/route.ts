import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerSession } from "@/lib/auth";
import { listAddresses, setDefaultAddress } from "@/lib/addresses";
import { addressSchema } from "@/lib/addressSchema";

/** Edit an address, or { makeDefault: true } to make it the default. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = getCustomerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const own = await prisma.customerAddress.findFirst({ where: { id: params.id, customerId: session.id } });
  if (!own) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (body?.makeDefault === true) {
    await setDefaultAddress(session.id, own.id);
  } else {
    const parsed = addressSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Please fill all fields" }, { status: 400 });
    }
    const { isDefault, ...data } = parsed.data;
    await prisma.customerAddress.update({ where: { id: own.id }, data });
    if (isDefault || own.isDefault) await setDefaultAddress(session.id, own.id);
  }
  return NextResponse.json({ addresses: await listAddresses(session.id) });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = getCustomerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const own = await prisma.customerAddress.findFirst({ where: { id: params.id, customerId: session.id } });
  if (!own) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.customerAddress.delete({ where: { id: own.id } });
  if (own.isDefault) {
    const next = await prisma.customerAddress.findFirst({ where: { customerId: session.id }, orderBy: { createdAt: "asc" } });
    if (next) await setDefaultAddress(session.id, next.id);
    else
      await prisma.customer.update({
        where: { id: session.id },
        data: { address: null, city: null, state: null, pincode: null },
      });
  }
  return NextResponse.json({ addresses: await listAddresses(session.id) });
}
