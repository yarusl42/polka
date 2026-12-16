import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Ban, CheckCircle2, ExternalLink, FileText, Gavel, LifeBuoy, PauseCircle, PlayCircle, Search, ShieldAlert, Store, Trash2, Undo2, Users, Warehouse, XCircle } from "lucide-react";
import { Avatar, EmptyState, ErrorState, FieldError, ListSkeleton, PageHeader, StatCard, Stars } from "@/components/common";
import { ProductImage } from "@/components/ProductArt";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Inbox } from "@/components/messages/Inbox";
import { adminApi, type AdminStoreDetail, type AdminPointDetail, type ReviewAction } from "@/lib/api";
import type { AppDocument } from "@/lib/types";
import { useQuery } from "@/hooks/useApi";
import { categoryName } from "@/lib/categories";
import { REPORT_REASON_LABEL } from "@/lib/conversations";
import { weekOrder, weekdayName } from "@/lib/hours";
import { cn, fmtDate, money, num, pct, relTime } from "@/lib/utils";
import { Card, ReviewRow } from "@/pages/onboarding/Shell";
import { getLocale, t } from "@/i18n";

// ---------------- Shared pieces ----------------
export const WORKSPACE_STATUS: Record<string, { label: string; tone: "neutral" | "warning" | "success" | "danger" | "info" }> = {
  onboarding: { label: t("admin.status.onboarding"), tone: "neutral" },
  pending_review: { label: t("admin.status.pendingReview"), tone: "warning" },
  active: { label: t("admin.status.active"), tone: "success" },
  paused: { label: t("admin.status.paused"), tone: "info" },
  suspended: { label: t("admin.status.suspended"), tone: "danger" },
};

function StatusBadge({ status }: { status: string }) {
  const s = WORKSPACE_STATUS[status] ?? { label: status, tone: "neutral" as const };
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}

/** Asks for a reason before an action that the other side is told about. */
function NoteDialog({ open, onOpenChange, title, description, confirmLabel, destructive, onSubmit }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description: string; confirmLabel: string; destructive?: boolean; onSubmit: (note: string) => Promise<unknown>;
}) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Label htmlFor="admin-note">{t("admin.note")}</Label>
        <Textarea id="admin-note" rows={4} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        <FieldError>{err}</FieldError>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setErr("");
              try {
                await onSubmit(note.trim());
                setNote("");
                onOpenChange(false);
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className="ps-9" />
    </div>
  );
}

function FilterTabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg border bg-background p-0.5 text-sm" role="group">
      {options.map(([k, label]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={cn("rounded-md px-3 py-1.5", value === k ? "bg-ink text-white" : "text-muted-foreground hover:text-foreground")}>{label}</button>
      ))}
    </div>
  );
}

function Documents({ docs }: { docs: AppDocument[] }) {
  if (!docs.length) return <p className="text-sm text-muted-foreground">{t("admin.noDocuments")}</p>;
  return (
    <ul className="space-y-2">
      {docs.map((d) => (
        <li key={d.id}>
          <a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm hover:bg-muted/60">
            <FileText className="h-5 w-5 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-medium">{d.fileName}</span>
            <span className="text-xs text-muted-foreground">{Math.max(1, Math.round(d.size / 1024))} KB</span>
            <ExternalLink className="h-4 w-4 text-muted-foreground" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Approve / reject / suspend / reactivate buttons for a store or pickup point. */
function ReviewActions({ status, kind, onAction }: { status: string; kind: "store" | "point"; onAction: (a: ReviewAction, note?: string) => Promise<unknown> }) {
  const [dialog, setDialog] = useState<"reject" | "suspend" | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (a: ReviewAction) => {
    setBusy(true);
    try {
      await onAction(a);
      toast.success(a === "approve" ? t("admin.approved") : t("admin.reactivated"));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const live = status === "active" || status === "paused";
  return (
    <div className="flex flex-wrap gap-2">
      {status === "pending_review" && (
        <>
          <Button loading={busy} onClick={() => run("approve")}><CheckCircle2 /> {t("admin.approve")}</Button>
          <Button variant="outline" onClick={() => setDialog("reject")}><XCircle /> {t("admin.requestChanges")}</Button>
        </>
      )}
      {live && <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setDialog("suspend")}><PauseCircle /> {t("admin.suspend")}</Button>}
      {status === "suspended" && <Button loading={busy} onClick={() => run("reactivate")}><PlayCircle /> {t("admin.reactivate")}</Button>}
      <NoteDialog
        open={dialog === "reject"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t("admin.requestChanges")}
        description={kind === "store" ? t("admin.rejectStoreHint") : t("admin.rejectPointHint")}
        confirmLabel={t("admin.sendBack")}
        onSubmit={(note) => onAction("reject", note).then(() => toast.success(t("admin.sentBack")))}
      />
      <NoteDialog
        open={dialog === "suspend"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t("admin.suspend")}
        description={kind === "store" ? t("admin.suspendStoreHint") : t("admin.suspendPointHint")}
        confirmLabel={t("admin.suspend")}
        destructive
        onSubmit={(note) => onAction("suspend", note).then(() => toast.success(t("admin.suspended")))}
      />
    </div>
  );
}

// ---------------- Overview ----------------
export function AdminOverview() {
  const nav = useNavigate();
  const { data: o, loading, error, refetch } = useQuery(() => adminApi.overview(), []);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !o) return <ListSkeleton rows={4} />;
  return (
    <div>
      <PageHeader title={t("admin.overviewTitle")} description={t("admin.overviewHint")} />
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t("admin.needsAttention")}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label={t("admin.pendingStores")} value={o.pendingStores} icon={Store} tone={o.pendingStores ? "warning" : "default"} onClick={() => nav("/admin/stores")} />
        <StatCard label={t("admin.pendingPoints")} value={o.pendingPoints} icon={Warehouse} tone={o.pendingPoints ? "warning" : "default"} onClick={() => nav("/admin/points")} />
        <StatCard label={t("admin.openReports")} value={o.openReports} icon={ShieldAlert} tone={o.openReports ? "danger" : "default"} onClick={() => nav("/admin/moderation")} />
        <StatCard label={t("admin.openDisputes")} value={o.openDisputes} icon={Gavel} tone={o.openDisputes ? "danger" : "default"} onClick={() => nav("/admin/disputes")} />
        <StatCard label={t("admin.openSupport")} value={o.openSupport} icon={LifeBuoy} onClick={() => nav("/admin/support")} />
      </div>
      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t("admin.marketplace")}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("admin.gmv30d")} value={money(o.gmv30d, { currency: "ILS" })} hint={t("admin.orders30d", { count: o.orders30d })} />
        <StatCard label={t("admin.commission30d")} value={money(o.commission30d, { currency: "ILS" })} hint={t("admin.rate", { rate: pct(o.commissionRate) })} />
        <StatCard label={t("admin.liveStores")} value={num(o.activeStores)} hint={t("admin.livePoints", { count: o.activePoints })} />
        <StatCard label={t("admin.liveProducts")} value={num(o.liveProducts)} hint={t("admin.blockedProducts", { count: o.blockedProducts })} />
        <StatCard label={t("admin.users")} value={num(o.users)} onClick={() => nav("/admin/users")} />
      </div>
    </div>
  );
}

// ---------------- Stores ----------------
export function AdminStores() {
  const [status, setStatus] = useState("pending_review");
  const [q, setQ] = useState("");
  const { data, loading, error, refetch } = useQuery(() => adminApi.stores({ status: status === "all" ? undefined : status, q }), [status, q]);
  return (
    <div>
      <PageHeader title={t("admin.storesTitle")} description={t("admin.storesHint")} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs value={status} onChange={setStatus} options={[["pending_review", WORKSPACE_STATUS.pending_review.label], ["active", WORKSPACE_STATUS.active.label], ["suspended", WORKSPACE_STATUS.suspended.label], ["onboarding", WORKSPACE_STATUS.onboarding.label], ["all", t("admin.all")]]} />
        <SearchBox value={q} onChange={setQ} label={t("admin.searchStores")} />
      </div>
      {error ? <ErrorState error={error} onRetry={refetch} /> : loading || !data ? <ListSkeleton rows={5} /> : !data.length ? <EmptyState icon={Store} title={t("admin.nothingHere")} /> : (
        <div className="overflow-x-auto rounded-xl border bg-background">
          <Table>
            <TableHeader><TableRow><TableHead>{t("admin.store")}</TableHead><TableHead>{t("admin.owner")}</TableHead><TableHead>{t("admin.statusCol")}</TableHead><TableHead>{t("admin.submitted")}</TableHead><TableHead className="text-end">{t("admin.productsOrders")}</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <Link to={`/admin/stores/${s.id}`} className="flex items-center gap-3 font-medium hover:underline">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: s.color }}>{s.name[0]}</span>
                      <span><span className="block">{s.name}</span><span className="block text-xs font-normal text-muted-foreground">{s.legalName || "—"} · {s.city}</span></span>
                    </Link>
                  </TableCell>
                  <TableCell><span className="block">{s.ownerName}</span><span className="block text-xs text-muted-foreground">{s.ownerEmail}</span></TableCell>
                  <TableCell><StatusBadge status={s.status} /></TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{s.submittedAt ? relTime(s.submittedAt) : "—"}</TableCell>
                  <TableCell className="text-end tabular-nums">{s.products} / {s.orders}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function CommissionCard({ s }: { s: AdminStoreDetail }) {
  const [value, setValue] = useState(s.commissionOverride == null ? "" : String(Math.round(s.commissionOverride * 1000) / 10));
  const [err, setErr] = useState("");
  const save = async (rate: number | null) => {
    setErr("");
    try {
      await adminApi.setStoreCommission(s.id, rate);
      toast.success(t("admin.commissionSaved"));
      if (rate == null) setValue("");
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <Card title={t("admin.commissionTitle")} description={t("admin.commissionStoreHint", { rate: pct(s.defaultCommissionRate, 1) })}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="store-commission">{t("admin.ownRate")}</Label>
          <Input id="store-commission" type="number" min={0} max={50} step="0.5" dir="ltr" className="w-32" placeholder={String(Math.round(s.defaultCommissionRate * 1000) / 10)} value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <Button onClick={() => save(value === "" ? null : Number(value) / 100)}>{t("admin.save")}</Button>
        {s.commissionOverride != null && <Button variant="ghost" onClick={() => save(null)}><Undo2 /> {t("admin.useDefault")}</Button>}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t("admin.currentRate", { rate: pct(s.commissionRate, 1) })}</p>
      <FieldError>{err}</FieldError>
    </Card>
  );
}

function Team({ owner, members }: { owner: AdminStoreDetail["owner"]; members: AdminStoreDetail["members"] }) {
  return (
    <Card title={t("admin.ownerTeam")}>
      <dl className="divide-y">
        <ReviewRow label={t("admin.owner")} value={<>{owner.name} · <a className="hover:underline" href={`mailto:${owner.email}`}>{owner.email}</a>{owner.phone ? ` · ${owner.phone}` : ""}{owner.blockedAt ? <Badge tone="danger" className="ms-2">{t("admin.blocked")}</Badge> : null}</>} />
        <ReviewRow label={t("admin.accountSince")} value={fmtDate(owner.createdAt)} />
        <ReviewRow label={t("admin.team")} value={members.map((m) => `${m.name} (${m.role})`).join(", ")} />
      </dl>
    </Card>
  );
}

export function AdminStoreDetail() {
  const { id = "" } = useParams();
  const { data: s, loading, error, refetch } = useQuery(() => adminApi.store(id), [id]);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !s) return <ListSkeleton rows={6} />;
  return (
    <div className="max-w-4xl space-y-4">
      <Link to="/admin/stores" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t("admin.storesTitle")}</Link>
      <PageHeader
        title={<span className="flex items-center gap-3">{s.name} <StatusBadge status={s.status} /></span>}
        description={s.submittedAt ? t("admin.submittedOn", { date: fmtDate(s.submittedAt, true) }) : t("admin.createdOn", { date: fmtDate(s.createdAt) })}
        actions={<ReviewActions status={s.status} kind="store" onAction={(a, note) => adminApi.storeAction(s.id, a, note)} />}
      />
      {s.reviewNote && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{t("admin.lastNote", { note: s.reviewNote })}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("admin.documents")}><Documents docs={s.documents} /></Card>
        <Card title={t("admin.business")}>
          <dl className="divide-y">
            <ReviewRow label={t("admin.businessType")} value={s.businessType === "company" ? t("onboarding.forms.company") : t("onboarding.forms.soleProprietor")} />
            <ReviewRow label={t("admin.legalName")} value={s.legalName} />
            <ReviewRow label={t("admin.taxId")} value={<span dir="ltr">{s.taxId}</span>} />
            <ReviewRow label={t("admin.legalAddress")} value={s.legalAddress} />
            <ReviewRow label={t("admin.payouts")} value={s.payoutBank ? `${s.payoutHolder} · ${s.payoutBank} •••• ${s.payoutAccountLast4}` : ""} />
          </dl>
        </Card>
      </div>
      <Card title={t("admin.storefront")}>
        <dl className="divide-y">
          <ReviewRow label={t("admin.description")} value={s.description} />
          <ReviewRow label={t("admin.categories")} value={s.categoryIds.map(categoryName).join(", ")} />
          <ReviewRow label={t("admin.contacts")} value={`${s.contactEmail} · ${s.contactPhone}`} />
          <ReviewRow label={t("admin.warehouse")} value={`${s.city}, ${s.warehouseAddress} · ${t("onboarding.storeOnboarding.other", { count: s.handlingDays })}`} />
          <ReviewRow label={t("admin.activity")} value={t("admin.activityValue", { products: s.stats.products, orders: s.stats.orders, revenue: money(s.stats.revenue, { currency: "ILS" }), disputes: s.stats.disputes })} />
        </dl>
        {s.status === "active" && <Button asChild variant="link" className="mt-2 px-0"><Link to={`/catalog?seller=${s.id}`}><ExternalLink /> {t("admin.openInCatalog")}</Link></Button>}
      </Card>
      <Team owner={s.owner} members={s.members} />
      <CommissionCard key={String(s.commissionOverride)} s={s} />
    </div>
  );
}

// ---------------- Pickup points ----------------
export function AdminPoints() {
  const [status, setStatus] = useState("pending_review");
  const [q, setQ] = useState("");
  const { data, loading, error, refetch } = useQuery(() => adminApi.points({ status: status === "all" ? undefined : status, q }), [status, q]);
  return (
    <div>
      <PageHeader title={t("admin.pointsTitle")} description={t("admin.pointsHint")} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs value={status} onChange={setStatus} options={[["pending_review", WORKSPACE_STATUS.pending_review.label], ["active", WORKSPACE_STATUS.active.label], ["paused", WORKSPACE_STATUS.paused.label], ["suspended", WORKSPACE_STATUS.suspended.label], ["onboarding", WORKSPACE_STATUS.onboarding.label], ["all", t("admin.all")]]} />
        <SearchBox value={q} onChange={setQ} label={t("admin.searchPoints")} />
      </div>
      {error ? <ErrorState error={error} onRetry={refetch} /> : loading || !data ? <ListSkeleton rows={5} /> : !data.length ? <EmptyState icon={Warehouse} title={t("admin.nothingHere")} /> : (
        <div className="overflow-x-auto rounded-xl border bg-background">
          <Table>
            <TableHeader><TableRow><TableHead>{t("admin.point")}</TableHead><TableHead>{t("admin.owner")}</TableHead><TableHead>{t("admin.statusCol")}</TableHead><TableHead>{t("admin.submitted")}</TableHead><TableHead className="text-end">{t("admin.ordersCol")}</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.map((p) => (
                <TableRow key={p.id}>
                  <TableCell><Link to={`/admin/points/${p.id}`} className="font-medium hover:underline">{p.name}</Link><span className="block text-xs text-muted-foreground">{p.city}, {p.address}</span></TableCell>
                  <TableCell><span className="block">{p.ownerName}</span><span className="block text-xs text-muted-foreground">{p.ownerEmail}</span></TableCell>
                  <TableCell><StatusBadge status={p.status} /></TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{p.submittedAt ? relTime(p.submittedAt) : "—"}</TableCell>
                  <TableCell className="text-end tabular-nums">{p.orders}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function hoursText(p: AdminPointDetail) {
  return weekOrder(getLocale()).map((d) => `${weekdayName(d)} ${p.hours[d]?.open ? `${p.hours[d].from}–${p.hours[d].to}` : "—"}`).join(" · ");
}

export function AdminPointDetail() {
  const { id = "" } = useParams();
  const { data: p, loading, error, refetch } = useQuery(() => adminApi.point(id), [id]);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !p) return <ListSkeleton rows={6} />;
  return (
    <div className="max-w-4xl space-y-4">
      <Link to="/admin/points" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t("admin.pointsTitle")}</Link>
      <PageHeader
        title={<span className="flex items-center gap-3">{p.name} <StatusBadge status={p.status} /></span>}
        description={p.submittedAt ? t("admin.submittedOn", { date: fmtDate(p.submittedAt, true) }) : t("admin.createdOn", { date: fmtDate(p.createdAt) })}
        actions={<ReviewActions status={p.status} kind="point" onAction={(a, note) => adminApi.pointAction(p.id, a, note)} />}
      />
      {p.reviewNote && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{t("admin.lastNote", { note: p.reviewNote })}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("admin.documents")}><Documents docs={p.documents} /></Card>
        <Card title={t("admin.business")}>
          <dl className="divide-y">
            <ReviewRow label={t("admin.legalName")} value={p.legalName} />
            <ReviewRow label={t("admin.taxId")} value={<span dir="ltr">{p.taxId}</span>} />
            <ReviewRow label={t("admin.payouts")} value={p.payoutBank ? `${p.payoutHolder} · ${p.payoutBank} •••• ${p.payoutAccountLast4}` : ""} />
          </dl>
        </Card>
      </div>
      <Card title={t("admin.location")}>
        <dl className="divide-y">
          <ReviewRow label={t("admin.address")} value={`${p.city}, ${p.address}`} />
          <ReviewRow label={t("admin.directions")} value={p.directions} />
          <ReviewRow label={t("admin.phone")} value={<span dir="ltr">{p.phone}</span>} />
          <ReviewRow label={t("admin.hours")} value={hoursText(p)} />
          <ReviewRow label={t("admin.capacity")} value={t("admin.capacityValue", { capacity: p.capacity, days: p.storageDays })} />
          <ReviewRow label={t("admin.activity")} value={t("admin.pointActivity", { orders: p.stats.orders ?? 0, waiting: p.stats.waiting ?? 0 })} />
        </dl>
      </Card>
      <Team owner={p.owner} members={p.members} />
    </div>
  );
}

// ---------------- Moderation ----------------
function ReportsTab() {
  const { data, loading, error, refetch } = useQuery(() => adminApi.reports("open"), []);
  const [action, setAction] = useState<{ kind: "block" | "remove"; id: string } | null>(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !data) return <ListSkeleton rows={4} />;
  if (!data.length) return <EmptyState icon={ShieldAlert} title={t("admin.noReports")} description={t("admin.noReportsHint")} />;
  return (
    <ul className="space-y-3">
      {data.map((r) => (
        <li key={r.id} className="rounded-xl border bg-background p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={r.targetType === "product" ? "info" : "warning"}>{r.targetType === "product" ? t("admin.product") : t("admin.review")}</Badge>
            <span className="font-medium">{REPORT_REASON_LABEL[r.reason] ?? r.reason}</span>
            <span className="text-muted-foreground">· {r.reporterName} · {relTime(r.createdAt)}</span>
          </div>
          <p className="mt-2 line-clamp-3 text-sm">{r.targetText ?? t("admin.deleted")}</p>
          {r.comment && <p className="mt-1 text-sm text-muted-foreground">“{r.comment}”</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {r.productId && <Button asChild size="sm" variant="ghost"><Link to={`/product/${r.productId}`} target="_blank"><ExternalLink /> {t("admin.open")}</Link></Button>}
            {r.targetType === "product" ? (
              <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => setAction({ kind: "block", id: r.targetId })}><Ban /> {t("admin.blockProduct")}</Button>
            ) : (
              <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => setAction({ kind: "remove", id: r.targetId })}><Trash2 /> {t("admin.removeReview")}</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => adminApi.dismissReport(r.id).then(() => toast.success(t("admin.dismissed")), (e) => toast.error((e as Error).message))}>{t("admin.dismiss")}</Button>
          </div>
        </li>
      ))}
      <NoteDialog
        open={!!action}
        onOpenChange={(o) => !o && setAction(null)}
        title={action?.kind === "block" ? t("admin.blockProduct") : t("admin.removeReview")}
        description={action?.kind === "block" ? t("admin.blockHint") : t("admin.removeReviewHint")}
        confirmLabel={action?.kind === "block" ? t("admin.block") : t("admin.remove")}
        destructive
        onSubmit={async (note) => {
          if (!action) return;
          if (action.kind === "block") await adminApi.blockProduct(action.id, note);
          else await adminApi.removeReview(action.id, note);
          toast.success(action.kind === "block" ? t("admin.productBlocked") : t("admin.reviewRemoved"));
        }}
      />
    </ul>
  );
}

function ProductsTab() {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [blocking, setBlocking] = useState<string | null>(null);
  const { data, loading, error, refetch } = useQuery(() => adminApi.products({ filter, q }), [filter, q]);
  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs value={filter} onChange={setFilter} options={[["all", t("admin.all")], ["reported", t("admin.reported")], ["blocked", t("admin.blockedFilter")]]} />
        <SearchBox value={q} onChange={setQ} label={t("admin.searchProducts")} />
      </div>
      {error ? <ErrorState error={error} onRetry={refetch} /> : loading || !data ? <ListSkeleton rows={5} /> : !data.length ? <EmptyState title={t("admin.nothingHere")} /> : (
        <ul className="divide-y rounded-xl border bg-background">
          {data.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
              <ProductImage src={p.image} alt={p.title} className="h-12 w-12 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <Link to={`/product/${p.id}`} target="_blank" className="block truncate font-medium hover:underline">{p.title}</Link>
                <p className="truncate text-xs text-muted-foreground">{p.sellerName} · {money(p.price, { currency: "ILS" })}{p.openReports ? ` · ${t("admin.reportsCount", { count: p.openReports })}` : ""}</p>
                {p.blockReason && <p className="text-xs text-red-700">{p.blockReason}</p>}
              </div>
              {p.blockedAt ? (
                <Button size="sm" variant="outline" onClick={() => adminApi.unblockProduct(p.id).then(() => toast.success(t("admin.productUnblocked")), (e) => toast.error((e as Error).message))}><Undo2 /> {t("admin.unblock")}</Button>
              ) : (
                <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => setBlocking(p.id)}><Ban /> {t("admin.block")}</Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <NoteDialog open={!!blocking} onOpenChange={(o) => !o && setBlocking(null)} title={t("admin.blockProduct")} description={t("admin.blockHint")} confirmLabel={t("admin.block")} destructive
        onSubmit={(note) => adminApi.blockProduct(blocking!, note).then(() => toast.success(t("admin.productBlocked")))} />
    </div>
  );
}

function ReviewsTab() {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const { data, loading, error, refetch } = useQuery(() => adminApi.reviews({ filter, q }), [filter, q]);
  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs value={filter} onChange={setFilter} options={[["all", t("admin.all")], ["reported", t("admin.reported")]]} />
        <SearchBox value={q} onChange={setQ} label={t("admin.searchReviews")} />
      </div>
      {error ? <ErrorState error={error} onRetry={refetch} /> : loading || !data ? <ListSkeleton rows={5} /> : !data.length ? <EmptyState title={t("admin.nothingHere")} /> : (
        <ul className="space-y-3">
          {data.map((r) => (
            <li key={r.id} className="rounded-xl border bg-background p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{r.authorName}</span>
                <Stars value={r.rating} />
                <span className="text-muted-foreground">· <Link className="hover:underline" to={`/product/${r.productId}`} target="_blank">{r.productTitle}</Link> · {fmtDate(r.createdAt)}</span>
                {r.openReports > 0 && <Badge tone="danger">{t("admin.reportsCount", { count: r.openReports })}</Badge>}
              </div>
              <p className="mt-2 text-sm">{r.text}</p>
              <Button size="sm" variant="ghost" className="mt-2 text-destructive hover:text-destructive" onClick={() => setRemoving(r.id)}><Trash2 /> {t("admin.removeReview")}</Button>
            </li>
          ))}
        </ul>
      )}
      <NoteDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title={t("admin.removeReview")} description={t("admin.removeReviewHint")} confirmLabel={t("admin.remove")} destructive
        onSubmit={(note) => adminApi.removeReview(removing!, note).then(() => toast.success(t("admin.reviewRemoved")))} />
    </div>
  );
}

export function AdminModeration() {
  return (
    <div>
      <PageHeader title={t("admin.moderationTitle")} description={t("admin.moderationHint")} />
      <Tabs defaultValue="reports">
        <TabsList>
          <TabsTrigger value="reports">{t("admin.reports")}</TabsTrigger>
          <TabsTrigger value="products">{t("admin.products")}</TabsTrigger>
          <TabsTrigger value="reviews">{t("admin.reviews")}</TabsTrigger>
        </TabsList>
        <TabsContent value="reports"><ReportsTab /></TabsContent>
        <TabsContent value="products"><ProductsTab /></TabsContent>
        <TabsContent value="reviews"><ReviewsTab /></TabsContent>
      </Tabs>
    </div>
  );
}

// ---------------- Disputes & support ----------------
export function AdminDisputes() {
  return <Inbox scope="admin" kind="dispute" basePath="/admin/disputes" title={t("admin.disputesTitle")} emptyTitle={t("admin.noDisputes")} emptyText={t("admin.noDisputesHint")} />;
}

export function AdminSupport() {
  return <Inbox scope="admin" kind="support" basePath="/admin/support" title={t("admin.supportTitle")} emptyTitle={t("admin.noSupport")} emptyText={t("admin.noSupportHint")} />;
}

// ---------------- Users ----------------
export function AdminUsers() {
  const [q, setQ] = useState("");
  const [blocking, setBlocking] = useState<{ id: string; name: string } | null>(null);
  const { data, loading, error, refetch } = useQuery(() => adminApi.users(q), [q]);
  return (
    <div>
      <PageHeader title={t("admin.usersTitle")} description={t("admin.usersHint")} actions={<SearchBox value={q} onChange={setQ} label={t("admin.searchUsers")} />} />
      {error ? <ErrorState error={error} onRetry={refetch} /> : loading || !data ? <ListSkeleton rows={6} /> : !data.length ? <EmptyState icon={Users} title={t("admin.nothingHere")} /> : (
        <div className="overflow-x-auto rounded-xl border bg-background">
          <Table>
            <TableHeader><TableRow><TableHead>{t("admin.user")}</TableHead><TableHead>{t("admin.roles")}</TableHead><TableHead>{t("admin.joined")}</TableHead><TableHead className="text-end">{t("admin.ordersCol")}</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {data.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar name={u.name} color="#3D405B" className="h-8 w-8 text-xs" />
                      <span><span className="block font-medium">{u.name}</span><span className="block text-xs text-muted-foreground">{u.email}</span></span>
                    </div>
                    {u.blockReason && <p className="mt-1 text-xs text-red-700">{u.blockReason}</p>}
                  </TableCell>
                  <TableCell className="space-x-1 space-y-1 rtl:space-x-reverse">
                    {u.isAdmin && <Badge tone="brand">{t("admin.adminRole")}</Badge>}
                    {u.storeName && <Badge tone="info">{u.storeName}</Badge>}
                    {u.pointName && <Badge tone="success">{u.pointName}</Badge>}
                    {u.blockedAt && <Badge tone="danger">{t("admin.blocked")}</Badge>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(u.createdAt)}</TableCell>
                  <TableCell className="text-end tabular-nums">{u.orders}</TableCell>
                  <TableCell className="text-end">
                    {!u.isAdmin && (u.blockedAt ? (
                      <Button size="sm" variant="outline" onClick={() => adminApi.unblockUser(u.id).then(() => toast.success(t("admin.userUnblocked")), (e) => toast.error((e as Error).message))}>{t("admin.unblock")}</Button>
                    ) : (
                      <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setBlocking({ id: u.id, name: u.name })}><Ban /> {t("admin.block")}</Button>
                    ))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <NoteDialog open={!!blocking} onOpenChange={(o) => !o && setBlocking(null)} title={t("admin.blockUser", { name: blocking?.name ?? "" })} description={t("admin.blockUserHint")} confirmLabel={t("admin.block")} destructive
        onSubmit={(note) => adminApi.blockUser(blocking!.id, note).then(() => toast.success(t("admin.userBlocked")))} />
    </div>
  );
}

// ---------------- Settings ----------------
export function AdminSettings() {
  const { data, loading, error, refetch } = useQuery(() => adminApi.settings(), []);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !data) return <ListSkeleton rows={3} />;
  return <SettingsForm key={`${data.commissionRate}-${data.lowStockThreshold}`} initial={data} />;
}

function SettingsForm({ initial }: { initial: { commissionRate: number; lowStockThreshold: number } }) {
  const [rate, setRate] = useState(String(Math.round(initial.commissionRate * 1000) / 10));
  const [threshold, setThreshold] = useState(String(initial.lowStockThreshold));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="max-w-2xl">
      <PageHeader title={t("admin.settingsTitle")} description={t("admin.settingsHint")} />
      <Card>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr("");
            setBusy(true);
            try {
              await adminApi.saveSettings({ commissionRate: Number(rate) / 100, lowStockThreshold: Number(threshold) });
              toast.success(t("admin.settingsSaved"));
            } catch (er) {
              setErr((er as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="set-commission">{t("admin.commissionLabel")}</Label>
            <Input id="set-commission" type="number" min={0} max={50} step="0.5" dir="ltr" className="w-32" value={rate} onChange={(e) => setRate(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t("admin.commissionHint")}</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="set-threshold">{t("admin.thresholdLabel")}</Label>
            <Input id="set-threshold" type="number" min={0} max={1000} dir="ltr" className="w-32" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t("admin.thresholdHint")}</p>
          </div>
          <FieldError>{err}</FieldError>
          <Button type="submit" loading={busy}>{t("admin.save")}</Button>
        </form>
      </Card>
    </div>
  );
}
