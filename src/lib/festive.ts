import { prisma } from "@/lib/prisma";

export const CHRISTMAS_SETTING_KEY = "christmas_theme";

/** Christmas season window (Indian time): 1 Dec – 1 Jan. Outside it the theme is always off. */
export function inChristmasSeason(now = new Date()) {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const month = ist.getUTCMonth(); // 0 = Jan, 11 = Dec
  return month === 11 || (month === 0 && ist.getUTCDate() <= 1);
}

/** Admin switch (Admin → Dashboard). ON by default during the season until switched off. */
export async function getChristmasSetting() {
  const row = await prisma.siteSetting.findUnique({ where: { key: CHRISTMAS_SETTING_KEY } }).catch(() => null);
  return row ? row.value === "on" : true;
}

export async function isChristmasThemeActive() {
  if (!inChristmasSeason()) return false;
  return getChristmasSetting();
}
