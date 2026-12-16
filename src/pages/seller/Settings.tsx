import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { ErrorState, ListSkeleton, PageHeader } from "@/components/common";
import { sellerApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { fmtDate, pct } from "@/lib/utils";
import { BusinessForm, PayoutForm, ShippingForm, StoreProfileForm } from "@/pages/onboarding/forms";
import { Card } from "@/pages/onboarding/Shell";
import { t } from "@/i18n";

export default function SellerSettings() {
  const { data: store, loading, error, refetch } = useQuery(() => sellerApi.store(), []);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !store) return <ListSkeleton rows={6} />;
  const saved = () => toast.success(t("seller.settings.changesSaved"));
  const readOnly = store.role !== "owner";
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader
        title={t("seller.settings.storeSettings")}
        description={t("seller.settings.storeOpenSinceCommission", { value: store.activatedAt ? fmtDate(store.activatedAt) : "", commissionRate: pct(store.commissionRate) })}
        actions={<Badge tone={store.status === "active" ? "success" : "warning"} dot>{store.status === "active" ? t("seller.settings.active") : t("seller.settings.suspended")}</Badge>}
      />
      {readOnly && <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">{t("seller.settings.onlyStoreOwnerChange")}</p>}
      <fieldset disabled={readOnly} className="space-y-4">
        <Card title={t("seller.settings.store")} description={t("seller.settings.nameCategoriesContactsCustomers")}>
          <StoreProfileForm key={`s-${store.name}`} initial={store} submitLabel={t("seller.settings.save")} onSubmit={(d) => sellerApi.saveSection("store", d).then(saved)} />
        </Card>
        <Card title={t("seller.settings.business")}>
          <BusinessForm initial={store} submitLabel={t("seller.settings.save")} onSubmit={(d) => sellerApi.saveSection("business", d).then(saved)} />
        </Card>
        <Card title={t("seller.settings.shipping")}>
          <ShippingForm initial={store} submitLabel={t("seller.settings.save")} onSubmit={(d) => sellerApi.saveSection("shipping", d).then(saved)} />
        </Card>
        <Card title={t("seller.settings.payouts")}>
          <PayoutForm key={`p-${store.payoutAccountLast4}`} initial={store} submitLabel={t("seller.settings.save")} onSubmit={(d) => sellerApi.saveSection("payouts", d).then(saved)} />
        </Card>
      </fieldset>
    </div>
  );
}
