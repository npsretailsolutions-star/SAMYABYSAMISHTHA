import { NextRequest, NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth";
import { addAddress, listAddresses } from "@/lib/addresses";
import { addressSchema } from "@/lib/addressSchema";


export async function GET() {
  const session = getCustomerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ addresses: await listAddresses(session.id) });
}

export async function POST(req: NextRequest) {
  const session = getCustomerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = addressSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Please fill all fields" }, { status: 400 });
  }
  await addAddress(session.id, parsed.data, parsed.data.isDefault);
  return NextResponse.json({ addresses: await listAddresses(session.id) }, { status: 201 });
}
