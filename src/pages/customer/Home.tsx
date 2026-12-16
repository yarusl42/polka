import { Link } from "react-router-dom";
import { ArrowRight, BadgePercent, MapPin, PackageOpen, RotateCcw, ShieldCheck, Store, Warehouse } from "lucide-react";
import { ProductArt } from "@/components/ProductArt";
import { ProductRail, ProductGrid } from "@/components/ProductCard";
import { EmptyState, ErrorState, GridSkeleton } from "@/components/common";
import { num } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { catalogApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { categoryName } from "@/lib/categories";
import { t } from "@/i18n";

const CAT_ART: Record<string, string> = {
  electronics: "art:headphones:#1F2937:#60A5FA:0",
  clothing: "art:hoodie:#E8452C:#FDE68A:0",
  shoes: "art:sneaker:#F9FAFB:#1B998B:0",
  home: "art:lamp:#F5F5F4:#F4A300:0",
  beauty: "art:serum:#FBCFE8:#C2185B:0",
  sports: "art:dumbbell:#1F2937:#F4A300:0",
  accessories: "art:backpack:#374151:#F4A300:0",
  toys: "art:teddy:#B5651D:#FDE68A:0",
  grocery: "art:mug:#16A34A:#FDE68A:0",
  books: "art:puzzle:#7C2D12:#FDE68A:0",
};

function Section({ title, link, children }: { title: string; link?: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-4 flex items-end justify-between gap-4">
        <h2 className="text-xl font-bold text-ink md:text-2xl">{title}</h2>
        {link && <Link to={link} className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">{t("customer.home.seeAll")}{" "}<ArrowRight className="h-4 w-4 rtl:-scale-x-100" /></Link>}
      </div>
      {children}
    </section>
  );
}

export default function HomePage() {
  const { data, loading, error, refetch } = useQuery(() => catalogApi.home(), []);
  const empty = data && data.stats.products === 0;
  return (
    <div className="container pt-4 md:pt-6">
      <div className="grid gap-3 md:grid-cols-3">
        <Link to="/catalog" className="group relative col-span-2 flex min-h-[220px] overflow-hidden rounded-2xl bg-primary text-white md:min-h-[300px]">
          <div className="relative z-10 flex max-w-[62%] flex-col justify-center p-6 md:p-10">
            <span className="text-sm font-medium text-white/80">{t("customer.home.independentStoresPickupNear")}</span>
            <span className="mt-2 text-3xl font-bold leading-[1.05] md:text-5xl">{t("customer.home.everythingNeedOneCatalog")}</span>
            <span className="mt-4 inline-flex w-fit items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-primary">{t("customer.home.goCatalog")}{" "}<ArrowRight className="h-4 w-4 rtl:-scale-x-100" /></span>
          </div>
          <div className="absolute -end-6 bottom-0 top-0 w-[48%] md:w-[42%]">
            <ProductArt src="art:backpack:#2B59C3:#F4A300:1" className="h-full w-full transition-transform duration-500 group-hover:scale-105" />
          </div>
        </Link>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-1">
          <Link to="/seller/onboarding" className="group relative flex min-h-[140px] overflow-hidden rounded-2xl bg-ink text-white">
            <div className="relative z-10 flex flex-col justify-end p-4 md:p-5">
              <Store className="mb-auto h-6 w-6 text-white/70" />
              <span className="text-xs text-white/70">{t("customer.home.sellers")}</span>
              <span className="text-lg font-bold leading-tight md:text-xl">{t("customer.home.openStorePolka")}</span>
            </div>
          </Link>
          <Link to="/pickup/onboarding" className="group relative flex min-h-[140px] overflow-hidden rounded-2xl bg-[#D1FAE5] text-ink">
            <div className="relative z-10 flex flex-col justify-end p-4 md:p-5">
              <Warehouse className="mb-auto h-6 w-6 text-[#0E7C70]" />
              <span className="text-xs text-ink/60">{t("customer.home.partners")}</span>
              <span className="text-lg font-bold leading-tight md:text-xl">{t("customer.home.openPickupPoint")}</span>
            </div>
          </Link>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 rounded-2xl bg-muted/70 p-3 text-sm sm:grid-cols-3">
        {[
          [MapPin, data && data.stats.pickupPoints > 0 ? t("customer.home.freeDeliveryPickupPoints", { pickupPoints: num(data.stats.pickupPoints) }) : t("customer.home.freeDeliveryPickupPoints2"), t("customer.home.pickupSixDigitCode")],
          [RotateCcw, t("customer.home.returnsWithin14Days"), t("customer.home.moneyBackCard")],
          [ShieldCheck, t("customer.home.secureOnlinePayment"), t("customer.home.sellerPaidAfterOrder")],
        ].map(([Icon, t, s]) => {
          const I = Icon as React.ComponentType<{ className?: string }>;
          return (
            <div key={t as string} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
              <I className="h-5 w-5 shrink-0 text-primary" />
              <div><p className="font-medium">{t as string}</p><p className="text-xs text-muted-foreground">{s as string}</p></div>
            </div>
          );
        })}
      </div>

      <Section title={t("customer.home.categories")}>
        <div className="grid grid-cols-5 gap-2 sm:gap-3 lg:grid-cols-10">
          {(data?.categories ?? []).map((c) => (
            <Link key={c.id} to={`/catalog?category=${c.slug}`} className="group flex flex-col items-center gap-2 text-center">
              <span className="aspect-square w-full overflow-hidden rounded-2xl"><ProductArt src={CAT_ART[c.slug] ?? "art:blocks:#9CA3AF:#E5E7EB:0"} className="transition-transform duration-300 group-hover:scale-105" /></span>
              <span className="text-xs font-medium sm:text-sm">{categoryName(c.slug)}</span>
            </Link>
          ))}
        </div>
      </Section>

      {error && <ErrorState className="mt-10" error={error} onRetry={refetch} />}
      {loading && <div className="mt-10"><GridSkeleton count={5} /></div>}
      {empty && (
        <EmptyState
          className="mt-10 rounded-2xl border"
          icon={PackageOpen}
          title={t("customer.home.catalogEmptyNow")}
          description={t("customer.home.productsAppearHereSoon")}
          action={<Button asChild><Link to="/seller/onboarding">{t("customer.home.firstSeller")}</Link></Button>}
        />
      )}
      {data && !empty && (
        <>
          {data.featured.length > 0 && <Section title={t("customer.home.editorSChoice")} link="/catalog?tag=featured"><ProductRail items={data.featured} /></Section>}
          {data.deals.length > 0 && (
            <>
              <section className="mt-10 flex flex-col items-start justify-between gap-4 overflow-hidden rounded-2xl bg-[#FEF3C7] p-6 md:flex-row md:items-center md:p-8">
                <div className="flex items-center gap-4">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-ink text-white"><BadgePercent className="h-6 w-6" /></span>
                  <div>
                    <p className="text-xl font-bold text-ink">{t("customer.home.deals")}</p>
                    <p className="text-sm text-ink/70">{t("customer.home.discountsSellersUpdatedTogether")}</p>
                  </div>
                </div>
                <Button asChild variant="ink"><Link to="/catalog?onSale=1&sort=discount">{t("customer.home.allDeals")}</Link></Button>
              </section>
              <Section title={t("customer.home.biggestDiscounts")} link="/catalog?onSale=1&sort=discount"><ProductRail items={data.deals} /></Section>
            </>
          )}
          {data.popular.length > 0 && <Section title={t("customer.home.popularNow")} link="/catalog?sort=popular"><ProductRail items={data.popular} /></Section>}
          {data.fresh.length > 0 && <Section title={t("customer.home.newest")} link="/catalog?sort=newest"><ProductRail items={data.fresh} /></Section>}
          {data.recommended.length > 0 && <Section title={t("customer.home.recommended")}><ProductGrid items={data.recommended} /></Section>}
        </>
      )}
    </div>
  );
}
