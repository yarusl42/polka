import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BadgePercent, Package, Store, Wallet } from "lucide-react";
import { ReviewNoteBanner, UnderReview } from "./ReviewState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmAction, FieldError, ListSkeleton } from "@/components/common";
import { authApi, sellerApi, type StoreSection } from "@/lib/api";
import type { StoreProfile } from "@/lib/types";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { categoryName } from "@/lib/categories";
import { pct } from "@/lib/utils";
import { BusinessForm, PayoutForm, ShippingForm, StoreProfileForm } from "./forms";
import { Card, OnboardingShell, ReviewRow } from "./Shell";
import { t } from "@/i18n";

const STEPS = [t("onboarding.storeOnboarding.store"), t("onboarding.storeOnboarding.business"), t("onboarding.storeOnboarding.shipping"), t("onboarding.storeOnboarding.payouts"), t("onboarding.storeOnboarding.review")];

export default function StoreOnboarding() {
  const nav = useNavigate();
  const { setUser } = useSession();
  const { data: store, loading } = useQuery(() => sellerApi.store(), []);
  const [step, setStep] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const [terms, setTerms] = useState(false);
  const [termsErr, setTermsErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<StoreProfile | null>(null);

  // Resume where the user stopped
  useEffect(() => {
    if (store && step === null) setStep(Math.min(store.onboardingStep, 4));
  }, [store, step]);
  useEffect(() => {
    if (store && (store.status === "active" || store.status === "suspended")) nav("/seller", { replace: true });
  }, [store, done, nav]);

  const refreshSession = async () => setUser(await authApi.me());
  const saveStep = (section: StoreSection, next: number) => async (data: unknown) => {
    await sellerApi.saveSection(section, data);
    if (section === "store") await refreshSession();
    setStep(next);
    window.scrollTo(0, 0);
  };

  if (loading) return <OnboardingShell title={t("onboarding.storeOnboarding.openStore")}><ListSkeleton rows={4} /></OnboardingShell>;

  const pending = done ?? (store?.status === "pending_review" ? store : null);
  if (pending) {
    return (
      <OnboardingShell title={t("review.storeUnderReview", { name: pending.name })}>
        <UnderReview kind="store" submittedAt={pending.submittedAt} documents={pending.documents} />
      </OnboardingShell>
    );
  }

  if (!store && !started) {
    return (
      <OnboardingShell title={t("onboarding.storeOnboarding.openStorePolka")} subtitle={t("onboarding.storeOnboarding.registrationTakesAbout5")}>
        <Card>
          <ul className="grid gap-4 sm:grid-cols-3">
            {[
              [Store, t("onboarding.storeOnboarding.storefrontCatalog"), t("onboarding.storeOnboarding.productsSharedPolkaCatalog")],
              [Package, t("onboarding.storeOnboarding.deliveryPickupPoints"), t("onboarding.storeOnboarding.shipOrderPickupNetwork")],
              [Wallet, t("onboarding.storeOnboarding.payoutsAccount"), t("onboarding.storeOnboarding.moneyOrderReachesBalance")],
            ].map(([Icon, t, d]) => {
              const I = Icon as React.ComponentType<{ className?: string }>;
              return (
                <li key={t as string} className="rounded-xl bg-muted/60 p-4">
                  <I className="h-6 w-6 text-primary" />
                  <p className="mt-2 font-semibold">{t as string}</p>
                  <p className="text-sm text-muted-foreground">{d as string}</p>
                </li>
              );
            })}
          </ul>
          <p className="mt-5 text-sm text-muted-foreground">{t("onboarding.storeOnboarding.needStoreNameContacts")}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={() => { setStarted(true); setStep(0); }}>{t("onboarding.storeOnboarding.startRegistration")}</Button>
            <Button size="lg" variant="outline" onClick={() => nav("/seller/join")}>{t("team.haveCode")}</Button>
          </div>
        </Card>
      </OnboardingShell>
    );
  }

  const current = step ?? 0;
  const stepsState = STEPS.map((title, i) => ({ title, done: !!store && store.onboardingStep > i && i < 4 }));
  const back = current > 0 ? () => setStep(current - 1) : undefined;

  return (
    <OnboardingShell
      title={store?.name ? t("onboarding.storeOnboarding.registeringStore", { name: store.name }) : t("onboarding.storeOnboarding.storeRegistration")}
      subtitle={t("onboarding.storeOnboarding.step", { value: current + 1, length: STEPS.length })}
      steps={stepsState}
      current={current}
      onStep={setStep}
      aside={
        store && (
          <div className="text-end">
            <ConfirmAction
              trigger={<Button variant="link" size="sm" className="text-muted-foreground">{t("onboarding.storeOnboarding.deleteApplication")}</Button>}
              title={t("onboarding.storeOnboarding.deleteStoreApplication")}
              description={t("onboarding.storeOnboarding.dataEnteredDeletedStart")}
              confirmLabel={t("onboarding.storeOnboarding.delete")}
              destructive
              onConfirm={async () => {
                await sellerApi.abandon();
                await refreshSession();
                toast.success(t("onboarding.storeOnboarding.applicationDeleted"));
                nav("/");
              }}
            />
          </div>
        )
      }
    >
      {store?.reviewNote && <ReviewNoteBanner note={store.reviewNote} />}
      {current === 0 && (
        <Card title={t("onboarding.storeOnboarding.store")} description={t("onboarding.storeOnboarding.nameCategoriesContactsCustomers")}>
          <StoreProfileForm initial={store} submitLabel={t("onboarding.storeOnboarding.saveContinue")} onSubmit={saveStep("store", 1)} />
        </Card>
      )}
      {current === 1 && (
        <Card title={t("onboarding.storeOnboarding.business")} description={t("onboarding.storeOnboarding.detailsContractTaxDocuments")}>
          <BusinessForm initial={store} submitLabel={t("onboarding.storeOnboarding.saveContinue")} onSubmit={saveStep("business", 2)} onBack={back} />
        </Card>
      )}
      {current === 2 && (
        <Card title={t("onboarding.storeOnboarding.shipping")} description={t("onboarding.storeOnboarding.whereOrdersPickedUp")}>
          <ShippingForm initial={store} submitLabel={t("onboarding.storeOnboarding.saveContinue")} onSubmit={saveStep("shipping", 3)} onBack={back} />
        </Card>
      )}
      {current === 3 && (
        <Card title={t("onboarding.storeOnboarding.payouts")} description={t("onboarding.storeOnboarding.accountThatReceiveMoney")}>
          <PayoutForm initial={store} submitLabel={t("onboarding.storeOnboarding.saveContinue")} onSubmit={saveStep("payouts", 4)} onBack={back} />
        </Card>
      )}
      {current === 4 && store && (
        <Card title={t("onboarding.storeOnboarding.checkDetails")} description={t("onboarding.storeOnboarding.ifEverythingCorrectAccept")}>
          <dl className="divide-y">
            <ReviewRow label={t("onboarding.storeOnboarding.name")} value={store.name} />
            <ReviewRow label={t("onboarding.storeOnboarding.categories")} value={store.categoryIds.map(categoryName).join(", ")} />
            <ReviewRow label={t("onboarding.storeOnboarding.contacts")} value={`${store.contactEmail} · ${store.contactPhone}`} />
            <ReviewRow label={t("onboarding.storeOnboarding.city")} value={store.city} />
            <ReviewRow label={t("onboarding.storeOnboarding.legalEntity")} value={`${store.legalName} · ${store.taxId}`} />
            <ReviewRow label={t("onboarding.storeOnboarding.warehouse")} value={store.warehouseAddress} />
            <ReviewRow label={t("onboarding.storeOnboarding.handlingTime")} value={t("onboarding.storeOnboarding.other", { count: store.handlingDays })} />
            <ReviewRow label={t("onboarding.storeOnboarding.payoutAccount")} value={`${store.payoutBank} •••• ${store.payoutAccountLast4}`} />
            <ReviewRow label={t("review.documents")} value={store.documents.map((d) => d.fileName).join(", ")} />
          </dl>
          <div className="mt-4 flex items-start gap-3 rounded-xl bg-primary/5 p-4 text-sm">
            <BadgePercent className="h-5 w-5 shrink-0 text-primary" />
            <p>{t("onboarding.storeOnboarding.marketplaceCommission")}{" "}<b>{pct(store.commissionRate)}</b> {" "}{t("onboarding.storeOnboarding.eachCollectedOrderIf")}</p>
          </div>
          <label className="mt-4 flex items-start gap-3 text-sm">
            <Checkbox checked={terms} onCheckedChange={(v) => { setTerms(!!v); setTermsErr(""); }} className="mt-0.5" />
            <span>{t("onboarding.storeOnboarding.iAcceptPolkaSeller")}</span>
          </label>
          <FieldError>{termsErr}</FieldError>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              size="lg"
              loading={busy}
              onClick={async () => {
                if (!terms) return setTermsErr(t("onboarding.storeOnboarding.acceptTermsContinue"));
                setBusy(true);
                try {
                  const s = await sellerApi.submit();
                  setDone(s);
                  await refreshSession();
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("review.submitForReview")}</Button>
            <Button variant="ghost" onClick={back}>{t("onboarding.storeOnboarding.back")}</Button>
          </div>
        </Card>
      )}
    </OnboardingShell>
  );
}
