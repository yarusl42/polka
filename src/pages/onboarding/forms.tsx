import { useState } from "react";
import { toast } from "sonner";
import { Check, FileText, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldError } from "@/components/common";
import { ApiError, catalogApi, uploadApi } from "@/lib/api";
import type { AppDocument, DayHours, PointProfile, StoreProfile } from "@/lib/types";
import { useQuery } from "@/hooks/useApi";
import { categoryName } from "@/lib/categories";
import { DEFAULT_HOURS, weekOrder, weekdayName } from "@/lib/hours";
import { t,getLocale } from "@/i18n";
import { cn } from "@/lib/utils";

type Errors = Record<string, string>;

/** Runs a save; maps a server validation error onto its field, otherwise shows a toast. */
async function save(fn: () => Promise<unknown>, setErrors: (e: Errors) => void, setBusy: (b: boolean) => void) {
  setBusy(true);
  try {
    await fn();
    return true;
  } catch (e) {
    const err = e as ApiError;
    if (err.field) setErrors({ [err.field.split(".")[0]]: err.message });
    else toast.error(err.message);
    return false;
  } finally {
    setBusy(false);
  }
}

export function Field({ id, label, error, hint, children, className }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <FieldError>{error}</FieldError> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const PHONE = /^\+?[\d\s\-()]{7,20}$/;
const EMAIL = /^\S+@\S+\.\S+$/;

interface FormProps<T> {
  initial?: Partial<T> | null;
  submitLabel: string;
  onSubmit: (data: any) => Promise<unknown>;
  onBack?: () => void;
}

function Actions({ busy, submitLabel, onBack }: { busy: boolean; submitLabel: string; onBack?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-2">
      <Button type="submit" loading={busy}>{submitLabel}</Button>
      {onBack && <Button type="button" variant="ghost" onClick={onBack}>{t("onboarding.forms.back")}</Button>}
    </div>
  );
}

/** Business documents for the application: uploaded privately, checked by Polka before the store or point goes live. */
export function DocumentsField({ value, onChange, error }: { value: AppDocument[]; onChange: (docs: AppDocument[]) => void; error?: string }) {
  const [busy, setBusy] = useState(false);
  const [uploadErr, setUploadErr] = useState("");
  return (
    <div className="space-y-1.5">
      <Label htmlFor="docs-input">{t("review.documents")}</Label>
      <p className="text-xs text-muted-foreground">{t("review.documentsHint")}</p>
      {value.length > 0 && (
        <ul className="space-y-1.5" aria-label={t("review.documents")}>
          {value.map((d) => (
            <li key={d.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <a href={d.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{d.fileName}</a>
              <span className="shrink-0 text-xs text-muted-foreground">{Math.max(1, Math.round(d.size / 1024))} KB</span>
              <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={t("review.removeDocument", { name: d.fileName })} onClick={() => onChange(value.filter((x) => x.id !== d.id))}>
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length < 5 && (
        <label className={cn("inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm hover:bg-muted/60", busy && "pointer-events-none opacity-60")}>
          <Paperclip className="h-4 w-4" />
          {busy ? t("review.uploading") : t("review.addDocument")}
          <input
            id="docs-input"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setBusy(true);
              setUploadErr("");
              try {
                onChange([...value, await uploadApi.document(file)]);
              } catch (er) {
                setUploadErr((er as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      )}
      <FieldError>{uploadErr || error}</FieldError>
    </div>
  );
}

// ---------------- Store ----------------
const STORE_COLORS = ["#E8452C", "#2B59C3", "#1B998B", "#7B5EA7", "#F4A300", "#C2185B", "#3D405B", "#16A34A"];

export function StoreProfileForm({ initial, submitLabel, onSubmit, onBack }: FormProps<StoreProfile>) {
  const { data: categories } = useQuery(() => catalogApi.categories(), []);
  const [f, setF] = useState({
    name: initial?.name ?? "", description: initial?.description ?? "", categoryIds: initial?.categoryIds ?? ([] as string[]), city: initial?.city ?? "",
    contactEmail: initial?.contactEmail ?? "", contactPhone: initial?.contactPhone ?? "", color: initial?.color ?? STORE_COLORS[0],
  });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const v: Errors = {};
        if (f.name.trim().length < 2) v.name = t("onboarding.forms.nameMust260");
        if (!f.categoryIds.length) v.categoryIds = t("onboarding.forms.chooseLeastOneCategory");
        if (f.city.trim().length < 2) v.city = t("onboarding.forms.enterCity");
        if (!EMAIL.test(f.contactEmail)) v.contactEmail = t("onboarding.forms.enterValidEmail");
        if (!PHONE.test(f.contactPhone)) v.contactPhone = t("onboarding.forms.enterValidPhoneNumber");
        setErrors(v);
        if (Object.keys(v).length) return;
        await save(() => onSubmit(f), setErrors, setBusy);
      }}
    >
      <Field id="s-name" label={t("onboarding.forms.storeName")} error={errors.name} hint={t("onboarding.forms.howCustomersSeeStore")}>
        <Input id="s-name" value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={!!errors.name} />
      </Field>
      <Field id="s-desc" label={t("onboarding.forms.description")} hint={t("onboarding.forms.coupleSentencesAboutWhat")}>
        <Textarea id="s-desc" rows={3} maxLength={600} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </Field>
      <div className="space-y-1.5">
        <Label>{t("onboarding.forms.productCategories")}</Label>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("onboarding.forms.productCategories")}>
          {categories?.map((c) => {
            const on = f.categoryIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => setF({ ...f, categoryIds: on ? f.categoryIds.filter((x) => x !== c.id) : [...f.categoryIds, c.id] })}
                className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors", on ? "border-ink bg-ink text-white" : "hover:border-foreground/40")}
              >
                {on && <Check className="h-3.5 w-3.5" />}
                {categoryName(c.slug)}
              </button>
            );
          })}
        </div>
        <FieldError>{errors.categoryIds}</FieldError>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="s-city" label={t("onboarding.forms.city")} error={errors.city}>
          <Input id="s-city" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} aria-invalid={!!errors.city} />
        </Field>
        <div className="space-y-1.5">
          <Label>{t("onboarding.forms.storeColor")}</Label>
          <div className="flex flex-wrap gap-2 pt-1">
            {STORE_COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={f.color === c} onClick={() => setF({ ...f, color: c })} className={cn("h-8 w-8 rounded-full ring-offset-2 transition", f.color === c && "ring-2 ring-ink")} style={{ background: c }} />
            ))}
          </div>
        </div>
        <Field id="s-email" label={t("onboarding.forms.emailCustomers")} error={errors.contactEmail}>
          <Input id="s-email" type="email" value={f.contactEmail} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} aria-invalid={!!errors.contactEmail} />
        </Field>
        <Field id="s-phone" label={t("onboarding.forms.phone")} error={errors.contactPhone}>
          <Input id="s-phone" type="tel" dir="ltr" placeholder="+972 50 000 0000" value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} aria-invalid={!!errors.contactPhone} />
        </Field>
      </div>
      <Actions busy={busy} submitLabel={submitLabel} onBack={onBack} />
    </form>
  );
}

export function BusinessForm({ initial, submitLabel, onSubmit, onBack }: FormProps<StoreProfile>) {
  const [f, setF] = useState({ businessType: initial?.businessType ?? "individual", legalName: initial?.legalName ?? "", taxId: initial?.taxId ?? "", legalAddress: initial?.legalAddress ?? "" });
  const [docs, setDocs] = useState<AppDocument[]>(initial?.documents ?? []);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const v: Errors = {};
        if (f.legalName.trim().length < 2) v.legalName = t("onboarding.forms.enterLegalName");
        if (!/^\d{5,15}$/.test(f.taxId.trim())) v.taxId = t("onboarding.forms.numberMustHave5");
        if (f.legalAddress.trim().length < 5) v.legalAddress = t("onboarding.forms.enterAddress");
        if (!docs.length) v.documentIds = t("errors.documents_required");
        setErrors(v);
        if (Object.keys(v).length) return;
        await save(() => onSubmit({ ...f, taxId: f.taxId.trim(), documentIds: docs.map((d) => d.id) }), setErrors, setBusy);
      }}
    >
      <div className="space-y-1.5">
        <Label>{t("onboarding.forms.businessType")}</Label>
        <RadioGroup value={f.businessType} onValueChange={(v) => setF({ ...f, businessType: v as "individual" | "company" })} className="sm:grid-cols-2">
          {([["individual", t("onboarding.forms.soleProprietor"), t("onboarding.forms.osekPaturOsekMurshe")], ["company", t("onboarding.forms.company"), t("onboarding.forms.registeredCompany")]] as const).map(([k, t, d]) => (
            <label key={k} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3", f.businessType === k ? "border-primary" : "hover:border-foreground/30")}>
              <RadioGroupItem value={k} className="mt-0.5" />
              <span><span className="block text-sm font-medium">{t}</span><span className="block text-xs text-muted-foreground">{d}</span></span>
            </label>
          ))}
        </RadioGroup>
      </div>
      <Field id="b-legal" label={f.businessType === "company" ? t("onboarding.forms.companyName") : t("onboarding.forms.ownerSFullName")} error={errors.legalName}>
        <Input id="b-legal" value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} aria-invalid={!!errors.legalName} />
      </Field>
      <Field id="b-tax" label={f.businessType === "company" ? t("onboarding.forms.companyNumber") : t("onboarding.forms.taxId")} error={errors.taxId} hint={t("onboarding.forms.digitsOnlyUsually9")}>
        <Input id="b-tax" inputMode="numeric" dir="ltr" value={f.taxId} onChange={(e) => setF({ ...f, taxId: e.target.value.replace(/\D/g, "").slice(0, 15) })} aria-invalid={!!errors.taxId} />
      </Field>
      <Field id="b-addr" label={t("onboarding.forms.legalAddress")} error={errors.legalAddress}>
        <Input id="b-addr" value={f.legalAddress} onChange={(e) => setF({ ...f, legalAddress: e.target.value })} aria-invalid={!!errors.legalAddress} />
      </Field>
      <DocumentsField value={docs} onChange={setDocs} error={errors.documentIds} />
      <Actions busy={busy} submitLabel={submitLabel} onBack={onBack} />
    </form>
  );
}

export function ShippingForm({ initial, submitLabel, onSubmit, onBack }: FormProps<StoreProfile>) {
  const [f, setF] = useState({ warehouseAddress: initial?.warehouseAddress ?? "", handlingDays: initial?.handlingDays ?? 1 });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (f.warehouseAddress.trim().length < 5) return setErrors({ warehouseAddress: t("onboarding.forms.enterAddress") });
        setErrors({});
        await save(() => onSubmit(f), setErrors, setBusy);
      }}
    >
      <Field id="sh-addr" label={t("onboarding.forms.warehouseShippingAddress")} error={errors.warehouseAddress} hint={t("onboarding.forms.courierPicksUpOrders")}>
        <Input id="sh-addr" value={f.warehouseAddress} onChange={(e) => setF({ ...f, warehouseAddress: e.target.value })} aria-invalid={!!errors.warehouseAddress} />
      </Field>
      <Field id="sh-days" label={t("onboarding.forms.orderHandlingTime")} hint={t("onboarding.forms.howManyBusinessDays")}>
        <Select value={String(f.handlingDays)} onValueChange={(v) => setF({ ...f, handlingDays: Number(v) })}>
          <SelectTrigger id="sh-days" className="sm:w-60"><SelectValue /></SelectTrigger>
          <SelectContent>{[1, 2, 3, 4, 5].map((n) => <SelectItem key={n} value={String(n)}>{t("onboarding.forms.other", { count: n })}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <Actions busy={busy} submitLabel={submitLabel} onBack={onBack} />
    </form>
  );
}

export function PayoutForm({ initial, submitLabel, onSubmit, onBack, withLegal }: FormProps<{ legalName: string; taxId: string; payoutHolder: string; payoutBank: string; payoutAccountLast4: string; documents: AppDocument[] }> & { withLegal?: boolean }) {
  const [f, setF] = useState({ legalName: initial?.legalName ?? "", taxId: initial?.taxId ?? "", holder: initial?.payoutHolder ?? "", bank: initial?.payoutBank ?? "", account: "" });
  const [docs, setDocs] = useState<AppDocument[]>(initial?.documents ?? []);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const last4 = initial?.payoutAccountLast4;
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const v: Errors = {};
        if (withLegal && f.legalName.trim().length < 2) v.legalName = t("onboarding.forms.enterLegalName");
        if (withLegal && !/^\d{5,15}$/.test(f.taxId.trim())) v.taxId = t("onboarding.forms.numberMustHave5");
        if (f.holder.trim().length < 2) v.holder = t("onboarding.forms.enterAccountHolder");
        if (f.bank.trim().length < 2) v.bank = t("onboarding.forms.enterBank");
        if (!(last4 && !f.account.trim()) && !/^[\d\s-]{6,34}$/.test(f.account.trim())) v.account = t("onboarding.forms.accountNumberLeast6");
        if (withLegal && !docs.length) v.documentIds = t("errors.documents_required");
        setErrors(v);
        if (Object.keys(v).length) return;
        const data = { holder: f.holder, bank: f.bank, account: f.account.trim(), ...(withLegal ? { legalName: f.legalName, taxId: f.taxId.trim(), documentIds: docs.map((d) => d.id) } : {}) };
        if (await save(() => onSubmit(data), setErrors, setBusy)) setF((x) => ({ ...x, account: "" }));
      }}
    >
      {withLegal && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="p-legal" label={t("onboarding.forms.legalNameCompanyName")} error={errors.legalName}>
            <Input id="p-legal" value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} aria-invalid={!!errors.legalName} />
          </Field>
          <Field id="p-tax" label={t("onboarding.forms.taxId2")} error={errors.taxId}>
            <Input id="p-tax" inputMode="numeric" dir="ltr" value={f.taxId} onChange={(e) => setF({ ...f, taxId: e.target.value.replace(/\D/g, "").slice(0, 15) })} aria-invalid={!!errors.taxId} />
          </Field>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="p-holder" label={t("onboarding.forms.accountHolder")} error={errors.holder}>
          <Input id="p-holder" value={f.holder} onChange={(e) => setF({ ...f, holder: e.target.value })} aria-invalid={!!errors.holder} />
        </Field>
        <Field id="p-bank" label={t("onboarding.forms.bank")} error={errors.bank}>
          <Input id="p-bank" value={f.bank} placeholder={t("onboarding.forms.exampleLeumi")} onChange={(e) => setF({ ...f, bank: e.target.value })} aria-invalid={!!errors.bank} />
        </Field>
      </div>
      <Field id="p-acc" label={t("onboarding.forms.accountNumber")} error={errors.account} hint={last4 ? t("onboarding.forms.currentAccountEnterNew", { last4 }) : t("onboarding.forms.branchAccountNumberWe")}>
        <Input id="p-acc" inputMode="numeric" dir="ltr" autoComplete="off" value={f.account} placeholder="12-345-678901" onChange={(e) => setF({ ...f, account: e.target.value.replace(/[^\d\s-]/g, "") })} aria-invalid={!!errors.account} />
      </Field>
      {withLegal && <DocumentsField value={docs} onChange={setDocs} error={errors.documentIds} />}
      <Actions busy={busy} submitLabel={submitLabel} onBack={onBack} />
    </form>
  );
}

// ---------------- Pickup point ----------------
export function PointLocationForm({ initial, submitLabel, onSubmit, onBack }: FormProps<PointProfile>) {
  const [f, setF] = useState({ name: initial?.name ?? "", city: initial?.city ?? "", address: initial?.address ?? "", directions: initial?.directions ?? "", phone: initial?.phone ?? "" });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const v: Errors = {};
        if (f.name.trim().length < 3) v.name = t("onboarding.forms.nameMust380");
        if (f.city.trim().length < 2) v.city = t("onboarding.forms.enterCity");
        if (f.address.trim().length < 5) v.address = t("onboarding.forms.enterAddress");
        if (!PHONE.test(f.phone)) v.phone = t("onboarding.forms.enterValidPhoneNumber");
        setErrors(v);
        if (Object.keys(v).length) return;
        await save(() => onSubmit(f), setErrors, setBusy);
      }}
    >
      <Field id="l-name" label={t("onboarding.forms.pointName")} error={errors.name} hint={t("onboarding.forms.howPointNamedCheckout")}>
        <Input id="l-name" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={!!errors.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
        <Field id="l-city" label={t("onboarding.forms.city")} error={errors.city}>
          <Input id="l-city" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} aria-invalid={!!errors.city} />
        </Field>
        <Field id="l-addr" label={t("onboarding.forms.address")} error={errors.address}>
          <Input id="l-addr" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} aria-invalid={!!errors.address} />
        </Field>
      </div>
      <Field id="l-dir" label={t("onboarding.forms.howFindUs")} hint={t("onboarding.forms.entranceFloorLandmarksOptional")}>
        <Textarea id="l-dir" rows={2} maxLength={500} value={f.directions} onChange={(e) => setF({ ...f, directions: e.target.value })} />
      </Field>
      <Field id="l-phone" label={t("onboarding.forms.pointPhone")} error={errors.phone}>
        <Input id="l-phone" type="tel" dir="ltr" placeholder="+972 3 000 0000" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} aria-invalid={!!errors.phone} className="sm:w-72" />
      </Field>
      <Actions busy={busy} submitLabel={submitLabel} onBack={onBack} />
    </form>
  );
}

export function PointHoursForm({ initial, submitLabel, onSubmit, onBack }: FormProps<PointProfile>) {
  const [hours, setHours] = useState<DayHours[]>(initial?.hours?.length === 7 ? initial.hours : DEFAULT_HOURS);
  const [f, setF] = useState({ storageDays: initial?.storageDays ?? 7, capacity: String(initial?.capacity ?? 100), acceptsReturns: initial?.acceptsReturns ?? true });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const setDay = (i: number, patch: Partial<DayHours>) => setHours((h) => h.map((d, k) => (k === i ? { ...d, ...patch } : d)));
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const v: Errors = {};
        if (!hours.some((d) => d.open)) v.hours = t("onboarding.forms.pointMustOpenLeast");
        else if (hours.some((d) => d.open && d.from >= d.to)) v.hours = t("onboarding.forms.closingTimeMustLater");
        const cap = Number(f.capacity);
        if (!Number.isInteger(cap) || cap < 10 || cap > 5000) v.capacity = t("onboarding.forms.n105000Parcels");
        setErrors(v);
        if (Object.keys(v).length) return;
        await save(() => onSubmit({ hours, storageDays: f.storageDays, capacity: cap, acceptsReturns: f.acceptsReturns }), setErrors, setBusy);
      }}
    >
      <div className="space-y-2">
        <Label>{t("onboarding.forms.openingHours")}</Label>
        <div className="divide-y rounded-xl border">
          {weekOrder(getLocale()).map((i) => {
            const d = hours[i];
            return (
              <div key={i} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="w-28 text-sm font-medium capitalize">{weekdayName(i, "long")}</span>
                <Switch checked={d.open} onCheckedChange={(v) => setDay(i, { open: v })} aria-label={weekdayName(i, "long")} />
                {d.open ? (
                  <span className="flex items-center gap-2" dir="ltr">
                    <Input type="time" value={d.from} onChange={(e) => setDay(i, { from: e.target.value })} className="h-9 w-[110px]" aria-label={t("onboarding.forms.opens")} />
                    <span className="text-muted-foreground">–</span>
                    <Input type="time" value={d.to} onChange={(e) => setDay(i, { to: e.target.value })} className="h-9 w-[110px]" aria-label={t("onboarding.forms.closes")} />
                  </span>
                ) : (
                  <span className="text-sm text-muted-foreground">{t("onboarding.forms.closed")}</span>
                )}
              </div>
            );
          })}
        </div>
        <FieldError>{errors.hours}</FieldError>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="h-storage" label={t("onboarding.forms.orderStoragePeriod")} hint={t("onboarding.forms.howManyDaysOrder")}>
          <Select value={String(f.storageDays)} onValueChange={(v) => setF({ ...f, storageDays: Number(v) })}>
            <SelectTrigger id="h-storage"><SelectValue /></SelectTrigger>
            <SelectContent>{[3, 5, 7, 10, 14].map((n) => <SelectItem key={n} value={String(n)}>{t("onboarding.forms.other", { count: n })}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field id="h-cap" label={t("onboarding.forms.capacityParcels")} error={errors.capacity} hint={t("onboarding.forms.howManyOrdersFit")}>
          <Input id="h-cap" inputMode="numeric" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value.replace(/\D/g, "").slice(0, 4) })} aria-invalid={!!errors.capacity} />
        </Field>
      </div>
      <label className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
        <span><span className="block font-medium">{t("onboarding.forms.acceptReturns")}</span><span className="text-xs text-muted-foreground">{t("onboarding.forms.customersBringItemsInspection")}</span></span>
        <Switch checked={f.acceptsReturns} onCheckedChange={(v) => setF({ ...f, acceptsReturns: v })} />
      </label>
      <Actions busy={busy} submitLabel={submitLabel} onBack={onBack} />
    </form>
  );
}
