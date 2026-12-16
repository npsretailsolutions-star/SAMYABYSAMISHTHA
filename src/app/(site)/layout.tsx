import { prisma } from "@/lib/prisma";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import PromoBar from "@/components/PromoBar";
import TrackVisit from "@/components/TrackVisit";
import WelcomePopup from "@/components/WelcomePopup";
import SignUpPopup from "@/components/SignUpPopup";
import MetaPixel from "@/components/MetaPixel";
import TawkToWidget from "@/components/TawkToWidget";
import { OffersProvider } from "@/components/OffersProvider";
import { getActiveOffers } from "@/lib/offersServer";
import { isChristmasThemeActive } from "@/lib/festive";
import Snowfall from "@/components/Snowfall";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const categories = await prisma.category.findMany({
    orderBy: { sortOrder: "asc" },
    select: { name: true, slug: true },
  });

  const [offers, christmas] = await Promise.all([getActiveOffers(), isChristmasThemeActive()]);

  return (
    <OffersProvider offers={offers}>
      <MetaPixel />
      <TrackVisit />
      <WelcomePopup />
      <SignUpPopup googleEnabled={Boolean(process.env.GOOGLE_CLIENT_ID)} />
      {christmas && <Snowfall />}
      <PromoBar offers={offers} christmas={christmas} />
      <Header categories={categories} christmas={christmas} />
      <main className="min-h-[60vh]">{children}</main>
      <Footer categories={categories} />
      <TawkToWidget />
    </OffersProvider>
  );
}
