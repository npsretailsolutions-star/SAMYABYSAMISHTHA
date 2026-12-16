import { prisma } from "@/lib/prisma";

export type AddressInput = {
  label?: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Customer's saved addresses (default first). Moves the old single profile address into the list on first use. */
export async function listAddresses(customerId: string) {
  let rows = await prisma.customerAddress.findMany({
    where: { customerId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  if (rows.length === 0) {
    const c = await prisma.customer.findUnique({ where: { id: customerId } });
    if (c?.address && c.city && c.state && c.pincode) {
      await prisma.customerAddress.create({
        data: {
          customerId,
          label: "Home",
          name: c.name,
          phone: c.phone,
          address: c.address,
          city: c.city,
          state: c.state,
          pincode: c.pincode,
          isDefault: true,
        },
      });
      rows = await prisma.customerAddress.findMany({ where: { customerId } });
    }
  }
  return rows;
}

/** Make one address the default and copy it to the customer profile (checkout prefill). */
export async function setDefaultAddress(customerId: string, addressId: string) {
  const a = await prisma.customerAddress.findFirst({ where: { id: addressId, customerId } });
  if (!a) return null;
  await prisma.$transaction([
    prisma.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } }),
    prisma.customerAddress.update({ where: { id: a.id }, data: { isDefault: true } }),
    prisma.customer.update({
      where: { id: customerId },
      data: { address: a.address, city: a.city, state: a.state, pincode: a.pincode },
    }),
  ]);
  return a;
}

export async function addAddress(customerId: string, input: AddressInput, makeDefault = false) {
  const count = await prisma.customerAddress.count({ where: { customerId } });
  const a = await prisma.customerAddress.create({
    data: { customerId, label: input.label || "Home", ...pick(input), isDefault: false },
  });
  if (makeDefault || count === 0) await setDefaultAddress(customerId, a.id);
  return a;
}

/** After an order: remember its address in the customer's list if it isn't there yet. */
export async function rememberOrderAddress(customerId: string, input: AddressInput) {
  const existing = await prisma.customerAddress.findMany({ where: { customerId } });
  const same = existing.find(
    (a) => norm(a.address) === norm(input.address) && a.pincode.trim() === input.pincode.trim()
  );
  if (same) return same;
  return addAddress(customerId, input);
}

function pick(i: AddressInput) {
  return {
    name: i.name.trim(),
    phone: i.phone.trim(),
    address: i.address.trim(),
    city: i.city.trim(),
    state: i.state.trim(),
    pincode: i.pincode.trim(),
  };
}
