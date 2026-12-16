import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Copy, KeyRound, Users, Warehouse, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmAction, FieldError, ListSkeleton } from "@/components/common";
import { authApi, pickupApi, type PointSection } from "@/lib/api";
import type { PointProfile } from "@/lib/types";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { weekOrder, weekdayName } from "@/lib/hours";
import { t,getLocale } from "@/i18n";

import { PayoutForm, PointHoursForm, PointLocationForm, Field } from "./forms";
import { ReviewNoteBanner, UnderReview } from "./ReviewState";
import { Card, OnboardingShell, ReviewRow } from "./Shell";

const STEPS = [t("onboarding.pointOnboarding.address"), t("onboarding.pointOnboarding.hoursStorage"), t("onboarding.pointOnboarding.businessDetails"), t("onboarding.pointOnboarding.review")];

export function hoursSummary(p: Pick<PointProfile, "hours">) {
  return weekOrder(getLocale())
    .map((i) => `${weekdayName(i)} ${p.hours[i]?.open ? `${p.hours[i].from}–${p.hours[i].to}` : t("onboarding.pointOnboarding.dayOff")}`)
    .join(", ");
}

export function InviteCode({ code }: { code: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="rounded-lg border-2 border-dashed px-4 py-2 font-mono text-2xl font-bold tracking-[0.25em]" dir="ltr">{code}</span>
      <Button
        variant="outline"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            toast.success(t("onboarding.pointOnboarding.codeCopied"));
          } catch {
            toast.error(t("onboarding.pointOnboarding.couldNotCopySelect"));
          }
        }}
      >
        <Copy /> {" "}{t("onboarding.pointOnboarding.copy")}</Button>
    </div>
  );
}

export default function PointOnboarding() {
  const nav = useNavigate();
  const { setUser } = useSession();
  const { data: point, loading } = useQuery(() => pickupApi.point(), []);
  const [step, setStep] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const [terms, setTerms] = useState(false);
  const [termsErr, setTermsErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<PointProfile | null>(null);

  useEffect(() => {
    if (point && step === null) setStep(Math.min(point.onboardingStep, 3));
  }, [point, step]);
  useEffect(() => {
    if (point && ["active", "paused", "suspended"].includes(point.status)) nav("/pickup", { replace: true });
  }, [point, done, nav]);

  const refreshSession = async () => setUser(await authApi.me());
  const saveStep = (section: PointSection, next: number) => async (data: unknown) => {
    await pickupApi.saveSection(section, data);
    if (section === "location") await refreshSession();
    setStep(next);
    window.scrollTo(0, 0);
  };

  if (loading) return <OnboardingShell title={t("onboarding.pointOnboarding.openPickupPoint")}><ListSkeleton rows={4} /></OnboardingShell>;

  const pending = done ?? (point?.status === "pending_review" ? point : null);
  if (pending) {
    return (
      <OnboardingShell title={t("review.pointUnderReview", { name: pending.name })}>
        <UnderReview kind="point" submittedAt={pending.submittedAt} documents={pending.documents} />
      </OnboardingShell>
    );
  }

  if (!point && !started) {
    return (
      <OnboardingShell title={t("onboarding.pointOnboarding.polkaPickupPoint")} subtitle={t("onboarding.pointOnboarding.receiveParcelsSellersHand")}>
        <div className="grid gap-4 md:grid-cols-2">
          <Card title={t("onboarding.pointOnboarding.openOwnPoint")} description={t("onboarding.pointOnboarding.ownersShopsKiosksOffices")}>
            <ul className="space-y-3 text-sm">
              {[
                [Warehouse, t("onboarding.pointOnboarding.addressOpeningHoursCapacity")],
                [Wallet, t("onboarding.pointOnboarding.payoutDetails")],
                [Users, t("onboarding.pointOnboarding.inviteStaffCode")],
              ].map(([Icon, t]) => {
                const I = Icon as React.ComponentType<{ className?: string }>;
                return <li key={t as string} className="flex items-center gap-3"><I className="h-5 w-5 text-[#0E7C70]" /> {t as string}</li>;
              })}
            </ul>
            <Button className="mt-5" size="lg" onClick={() => { setStarted(true); setStep(0); }}>{t("onboarding.pointOnboarding.startRegistration")}</Button>
          </Card>
          <Card title={t("onboarding.pointOnboarding.iWorkPoint")} description={t("onboarding.pointOnboarding.pointOwnerGive8")}>
            <KeyRound className="h-8 w-8 text-muted-foreground" />
            <Button asChild variant="outline" className="mt-5" size="lg"><Link to="/pickup/join">{t("onboarding.pointOnboarding.enterInviteCode")}</Link></Button>
          </Card>
        </div>
      </OnboardingShell>
    );
  }

  const current = step ?? 0;
  const back = current > 0 ? () => setStep(current - 1) : undefined;
  return (
    <OnboardingShell
      title={point?.name ? t("onboarding.pointOnboarding.registeringPoint", { name: point.name }) : t("onboarding.pointOnboarding.pickupPointRegistration")}
      subtitle={t("onboarding.pointOnboarding.step", { value: current + 1, length: STEPS.length })}
      steps={STEPS.map((title, i) => ({ title, done: !!point && point.onboardingStep > i && i < 3 }))}
      current={current}
      onStep={setStep}
      aside={
        point && (
          <div className="text-end">
            <ConfirmAction
              trigger={<Button variant="link" size="sm" className="text-muted-foreground">{t("onboarding.pointOnboarding.deleteApplication")}</Button>}
              title={t("onboarding.pointOnboarding.deletePickupPointApplication")}
              description={t("onboarding.pointOnboarding.dataEnteredDeletedStart")}
              confirmLabel={t("onboarding.pointOnboarding.delete")}
              destructive
              onConfirm={async () => {
                await pickupApi.abandon();
                await refreshSession();
                toast.success(t("onboarding.pointOnboarding.applicationDeleted"));
                nav("/");
              }}
            />
          </div>
        )
      }
    >
      {point?.reviewNote && <ReviewNoteBanner note={point.reviewNote} />}
      {current === 0 && (
        <Card title={t("onboarding.pointOnboarding.addressContacts")} description={t("onboarding.pointOnboarding.customersSeeTheseDetails")}>
          <PointLocationForm initial={point} submitLabel={t("onboarding.pointOnboarding.saveContinue")} onSubmit={saveStep("location", 1)} />
        </Card>
      )}
      {current === 1 && (
        <Card title={t("onboarding.pointOnboarding.openingHoursStorage")}>
          <PointHoursForm initial={point} submitLabel={t("onboarding.pointOnboarding.saveContinue")} onSubmit={saveStep("hours", 2)} onBack={back} />
        </Card>
      )}
      {current === 2 && (
        <Card title={t("onboarding.pointOnboarding.businessDetails")} description={t("onboarding.pointOnboarding.contractMonthlyPayoutsCollected")}>
          <PayoutForm withLegal initial={point} submitLabel={t("onboarding.pointOnboarding.saveContinue")} onSubmit={saveStep("business", 3)} onBack={back} />
        </Card>
      )}
      {current === 3 && point && (
        <Card title={t("onboarding.pointOnboarding.checkDetails")} description={t("onboarding.pointOnboarding.ifEverythingCorrectAccept")}>
          <dl className="divide-y">
            <ReviewRow label={t("onboarding.pointOnboarding.name")} value={point.name} />
            <ReviewRow label={t("onboarding.pointOnboarding.address")} value={`${point.city}, ${point.address}`} />
            <ReviewRow label={t("onboarding.pointOnboarding.phone")} value={point.phone} />
            <ReviewRow label={t("onboarding.pointOnboarding.openingHours")} value={hoursSummary(point)} />
            <ReviewRow label={t("onboarding.pointOnboarding.storage")} value={t("onboarding.pointOnboarding.other", { count: point.storageDays })} />
            <ReviewRow label={t("onboarding.pointOnboarding.capacity")} value={t("onboarding.pointOnboarding.other2", { count: point.capacity })} />
            <ReviewRow label={t("onboarding.pointOnboarding.returns")} value={point.acceptsReturns ? t("onboarding.pointOnboarding.accepted") : t("onboarding.pointOnboarding.notAccepted")} />
            <ReviewRow label={t("onboarding.pointOnboarding.legalEntity")} value={`${point.legalName} · ${point.taxId}`} />
            <ReviewRow label={t("onboarding.pointOnboarding.payoutAccount")} value={`${point.payoutBank} •••• ${point.payoutAccountLast4}`} />
            <ReviewRow label={t("review.documents")} value={point.documents.map((d) => d.fileName).join(", ")} />
          </dl>
          <label className="mt-4 flex items-start gap-3 text-sm">
            <Checkbox checked={terms} onCheckedChange={(v) => { setTerms(!!v); setTermsErr(""); }} className="mt-0.5" />
            <span>{t("onboarding.pointOnboarding.iAcceptPolkaPickup")}</span>
          </label>
          <FieldError>{termsErr}</FieldError>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              size="lg"
              loading={busy}
              onClick={async () => {
                if (!terms) return setTermsErr(t("onboarding.pointOnboarding.acceptTermsContinue"));
                setBusy(true);
                try {
                  const p = await pickupApi.submit();
                  setDone(p);
                  await refreshSession();
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("review.submitForReview")}</Button>
            <Button variant="ghost" onClick={back}>{t("onboarding.pointOnboarding.back")}</Button>
          </div>
        </Card>
      )}
    </OnboardingShell>
  );
}

export function JoinPointPage() {
  const nav = useNavigate();
  const { user, setUser } = useSession();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (user?.pickupPoint) {
    return (
      <OnboardingShell title={t("onboarding.pointOnboarding.alreadyPickupPointTeam")}>
        <Card>
          <p>{t("onboarding.pointOnboarding.accountAlreadyLinkedPoint", { name: user.pickupPoint.name })}</p>
          <Button asChild className="mt-4"><Link to={["onboarding", "pending_review"].includes(user.pickupPoint.status) ? "/pickup/onboarding" : "/pickup"}>{t("onboarding.pointOnboarding.go")}</Link></Button>
        </Card>
      </OnboardingShell>
    );
  }
  return (
    <OnboardingShell title={t("onboarding.pointOnboarding.joinPickupPoint")} subtitle={t("onboarding.pointOnboarding.askPointOwnerInvite")}>
      <Card>
        <form
          noValidate
          className="max-w-sm space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (code.trim().length < 4) return setErr(t("onboarding.pointOnboarding.enterInviteCode2"));
            setBusy(true);
            setErr("");
            try {
              const p = await pickupApi.join(code.trim());
              setUser(await authApi.me());
              toast.success(t("onboarding.pointOnboarding.joinedPoint", { name: p.name }));
              nav("/pickup", { replace: true });
            } catch (er) {
              setErr((er as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field id="code" label={t("onboarding.pointOnboarding.inviteCode")} error={err}>
            <Input id="code" dir="ltr" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} className="h-12 font-mono text-xl tracking-[0.2em]" aria-invalid={!!err} autoFocus />
          </Field>
          <Button type="submit" size="lg" loading={busy}>{t("onboarding.pointOnboarding.join")}</Button>
        </form>
      </Card>
    </OnboardingShell>
  );
}
