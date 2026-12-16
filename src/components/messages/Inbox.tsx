import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Gavel, LifeBuoy, MessageSquare, Send, Store } from "lucide-react";
import { Avatar, EmptyState, ErrorState, FieldError, ListSkeleton } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { adminApi, messagesApi } from "@/lib/api";
import type { ConversationDetail, ConversationSide, ConversationSummary } from "@/lib/types";
import { CONVERSATION_STATUS_LABEL, DISPUTE_REASON_LABEL, KIND_LABEL } from "@/lib/conversations";
import { useQuery } from "@/hooks/useApi";
import { cn, fmtDate, money, relTime } from "@/lib/utils";
import { t } from "@/i18n";

/** Who the conversation is with, from the reader's side. */
export function conversationTitle(c: ConversationSummary) {
  if (c.kind === "dispute") return t("msg.disputeTitle", { number: c.number ?? "", order: c.order?.number ?? "" });
  if (c.kind === "support") return c.side === "admin" ? `${c.subject} · ${c.customer.name}` : c.subject;
  return c.side === "seller" ? c.customer.name : c.store?.name ?? "";
}

function conversationSubtitle(c: ConversationSummary) {
  if (c.kind === "dispute") return c.side === "seller" ? c.customer.name : c.side === "admin" ? `${c.customer.name} · ${c.store?.name ?? ""}` : c.store?.name ?? "";
  if (c.kind === "store") return c.product?.title ?? (c.side === "seller" ? t("msg.kind.store") : c.subject);
  return KIND_LABEL.support;
}

const KIND_ICON = { store: Store, support: LifeBuoy, dispute: Gavel } as const;

function StatusPill({ c }: { c: ConversationSummary }) {
  if (c.status === "open") return null;
  return <Badge tone={c.status === "resolved" ? "success" : "neutral"} className="shrink-0">{CONVERSATION_STATUS_LABEL[c.status]}</Badge>;
}

export function ConversationList({ items, basePath, activeId }: { items: ConversationSummary[]; basePath: string; activeId?: string }) {
  return (
    <ul className="divide-y" aria-label={t("msg.conversations")}>
      {items.map((c) => {
        const Icon = KIND_ICON[c.kind];
        return (
          <li key={c.id}>
            <Link
              to={`${basePath}/${c.id}`}
              aria-current={c.id === activeId ? "page" : undefined}
              className={cn("flex gap-3 px-4 py-3 transition-colors hover:bg-muted/60", c.id === activeId && "bg-muted")}
            >
              {c.side === "customer" && c.store ? (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: c.store.color }}>{c.store.name[0]}</span>
              ) : c.kind === "store" ? (
                <Avatar name={c.customer.name} color={c.customer.avatarColor ?? "#3D405B"} className="h-10 w-10" />
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted"><Icon className="h-5 w-5 text-muted-foreground" /></span>
              )}
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className={cn("truncate text-sm", c.unread ? "font-bold" : "font-medium")}>{conversationTitle(c)}</span>
                  <span className="ms-auto shrink-0 text-xs text-muted-foreground">{relTime(c.lastMessageAt)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="truncate text-xs text-muted-foreground">{conversationSubtitle(c)}</span>
                  <StatusPill c={c} />
                </span>
                {c.lastMessage && (
                  <span className={cn("mt-0.5 line-clamp-1 text-sm", c.unread ? "text-foreground" : "text-muted-foreground")}>
                    {c.lastMessage.senderName}: {c.lastMessage.body}
                  </span>
                )}
              </span>
              {c.unread > 0 && <span className="mt-1 h-5 min-w-5 shrink-0 rounded-full bg-primary px-1.5 text-center text-[11px] font-bold leading-5 text-white" aria-label={t("msg.unread", { count: c.unread })}>{c.unread}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Bubble({ m }: { m: ConversationDetail["messages"][number] }) {
  const tone = m.senderRole === "admin" || m.senderRole === "system" ? "bg-amber-50 border border-amber-200 text-foreground" : m.mine ? "bg-ink text-white" : "bg-muted";
  return (
    <li className={cn("flex flex-col gap-1", m.mine ? "items-end" : "items-start")}>
      <span className="px-1 text-xs text-muted-foreground">{m.senderName} · {fmtDate(m.createdAt, true)}</span>
      <p className={cn("max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm", tone)}>{m.body}</p>
    </li>
  );
}

function Composer({ id }: { id: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await messagesApi.send(id, text.trim());
      setText("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="flex items-end gap-2 border-t p-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <Label htmlFor="msg-body" className="sr-only">{t("msg.writeMessage")}</Label>
      <Textarea
        id="msg-body"
        rows={2}
        maxLength={4000}
        value={text}
        placeholder={t("msg.writeMessage")}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            send();
          }
        }}
        className="min-h-[44px] flex-1 resize-none"
      />
      <Button type="submit" size="icon" loading={busy} disabled={!text.trim()} aria-label={t("msg.send")}><Send /></Button>
    </form>
  );
}

/** Admin decision on a dispute: refund part or all of the store's share, or reject; the note is sent to both sides. */
function ResolveDispute({ c }: { c: ConversationDetail }) {
  const [decision, setDecision] = useState<"refund" | "reject">("refund");
  const [amount, setAmount] = useState(String(c.refundable ?? ""));
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="space-y-3 border-t bg-amber-50/60 p-4" aria-label={t("msg.resolveDispute")}>
      <p className="font-semibold">{t("msg.resolveDispute")}</p>
      <RadioGroup value={decision} onValueChange={(v) => setDecision(v as "refund" | "reject")} className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="refund" /> {t("msg.decisionRefund")}</label>
        <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="reject" /> {t("msg.decisionReject")}</label>
      </RadioGroup>
      {decision === "refund" && (
        <div className="space-y-1">
          <Label htmlFor="refund-amount">{t("msg.refundAmount")}</Label>
          <Input id="refund-amount" type="number" min={0} step="0.01" dir="ltr" className="max-w-[180px]" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <p className="text-xs text-muted-foreground">{t("msg.refundableUpTo", { amount: money(c.refundable ?? 0, { cents: true, currency: "ILS" }) })}</p>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="resolve-note">{t("msg.decisionNote")}</Label>
        <Textarea id="resolve-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("msg.decisionNoteHint")} />
      </div>
      <FieldError>{err}</FieldError>
      <Button
        loading={busy}
        onClick={async () => {
          setErr("");
          setBusy(true);
          try {
            await adminApi.resolveDispute(c.id, { decision, amount: decision === "refund" ? Number(amount) : undefined, note: note.trim() });
            toast.success(t("msg.disputeResolved"));
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Gavel /> {t("msg.saveDecision")}
      </Button>
    </section>
  );
}

export function ConversationThread({ id, backTo }: { id: string; backTo: string }) {
  const { data: c, loading, error, refetch } = useQuery(() => messagesApi.get(id), [id]);
  const end = useRef<HTMLDivElement>(null);
  const count = c?.messages.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count]);
  if (loading) return <div className="p-4"><ListSkeleton rows={4} /></div>;
  if (error || !c) return <ErrorState error={error ?? new Error(t("errors.conversation_not_found"))} onRetry={refetch} className="m-4" />;
  const canClose = c.status === "open" && c.kind !== "dispute" && c.side !== "seller";
  const orderLink = c.order && (c.side === "customer" ? `/account/orders/${c.order.id}` : c.side === "seller" ? `/seller/orders/${c.order.id}` : undefined);
  return (
    <div className="flex h-full min-h-[480px] flex-col">
      <header className="flex items-start gap-3 border-b p-4">
        <Button asChild variant="ghost" size="icon" className="lg:hidden" aria-label={t("msg.backToList")}><Link to={backTo}><ArrowLeft className="rtl:rotate-180" /></Link></Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{conversationTitle(c)}</h2>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <span>{KIND_LABEL[c.kind]}</span>
            {c.product && <Link className="underline-offset-2 hover:underline" to={`/product/${c.product.id}`}>{c.product.title}</Link>}
            {c.order && (orderLink ? <Link className="underline-offset-2 hover:underline" to={orderLink}>{t("msg.order", { number: c.order.number })}</Link> : <span>{t("msg.order", { number: c.order.number })}</span>)}
            {c.disputeReason && <span>· {DISPUTE_REASON_LABEL[c.disputeReason] ?? c.disputeReason}</span>}
          </p>
        </div>
        <StatusPill c={c} />
        {canClose && (
          <Button variant="outline" size="sm" onClick={() => messagesApi.close(c.id).catch((e) => toast.error((e as Error).message))}>{t("msg.close")}</Button>
        )}
      </header>
      <ol className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {c.messages.map((m) => <Bubble key={m.id} m={m} />)}
        <div ref={end} />
      </ol>
      {c.status === "resolved" && c.kind === "dispute" && (
        <div className="flex items-start gap-3 border-t bg-success/5 p-4 text-sm">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
          <p>
            {c.resolution === "refund" ? t("msg.resolvedRefund", { amount: money(c.refundAmount ?? 0, { cents: true, currency: "ILS" }) }) : t("msg.resolvedRejected")}
            {c.resolutionNote ? ` ${c.resolutionNote}` : ""}
          </p>
        </div>
      )}
      {c.status === "open" && c.kind === "dispute" && c.side === "admin" && <ResolveDispute c={c} />}
      {c.status === "open" ? <Composer id={c.id} /> : c.status === "closed" && <p className="border-t p-4 text-sm text-muted-foreground">{t("msg.closedHint")}</p>}
    </div>
  );
}

/** A two-pane inbox: conversation list and the open thread (one pane at a time on small screens). */
export function Inbox({ scope, basePath, title, kind, actions, emptyTitle, emptyText }: {
  scope: ConversationSide; basePath: string; title: string; kind?: string; actions?: React.ReactNode; emptyTitle: string; emptyText: string;
}) {
  const { id } = useParams();
  const nav = useNavigate();
  const [filter, setFilter] = useState<"all" | "open">("all");
  const { data, loading, error, refetch } = useQuery(() => messagesApi.list(scope, { kind, status: filter === "open" ? "open" : undefined }), [scope, kind, filter]);
  // Open the newest conversation on wide screens
  useEffect(() => {
    if (!id && data?.length && window.matchMedia("(min-width: 1024px)").matches) nav(`${basePath}/${data[0].id}`, { replace: true });
  }, [id, data, basePath, nav]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">{title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border p-0.5 text-sm" role="group" aria-label={t("msg.filter")}>
            {(["all", "open"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("rounded-md px-3 py-1", filter === f ? "bg-ink text-white" : "text-muted-foreground hover:text-foreground")}>
                {f === "all" ? t("msg.filterAll") : t("msg.filterOpen")}
              </button>
            ))}
          </div>
          {actions}
        </div>
      </div>
      {!loading && !error && !data?.length && !id ? (
        // Nothing to pick yet: one empty state instead of an empty list beside an empty pane
        <EmptyState icon={MessageSquare} title={emptyTitle} description={emptyText} className="rounded-2xl border bg-background py-16" />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-background lg:grid lg:min-h-[560px] lg:grid-cols-[340px_1fr]">
          <div className={cn("border-e", id && "hidden lg:block")}>
            {loading ? <div className="p-4"><ListSkeleton rows={5} /></div> : error ? <ErrorState error={error} onRetry={refetch} className="m-4" /> : data?.length ? (
              <ConversationList items={data} basePath={basePath} activeId={id} />
            ) : (
              <EmptyState icon={MessageSquare} title={emptyTitle} description={emptyText} className="py-16" />
            )}
          </div>
          <div className={cn(!id && "hidden lg:block")}>
            {id ? <ConversationThread id={id} backTo={basePath} /> : (
              <div className="hidden h-full items-center justify-center p-8 text-sm text-muted-foreground lg:flex">{t("msg.pickConversation")}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
