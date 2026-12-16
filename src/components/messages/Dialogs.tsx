import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldError } from "@/components/common";
import { messagesApi } from "@/lib/api";
import { DISPUTE_REASON_LABEL, REPORT_REASON_LABEL } from "@/lib/conversations";
import { t } from "@/i18n";

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setErr("");
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      setErr((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, setErr, run };
}

/** Shopper → store question, about a product or an order. Opens the conversation afterwards. */
export function ContactStoreDialog({ open, onOpenChange, sellerId, storeName, productId, productTitle, orderId }: {
  open: boolean; onOpenChange: (o: boolean) => void; sellerId: string; storeName: string; productId?: string; productTitle?: string; orderId?: string;
}) {
  const nav = useNavigate();
  const [body, setBody] = useState("");
  const { busy, err, run } = useSubmit();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("msg.contactStoreTitle", { store: storeName })}</DialogTitle>
          <DialogDescription>{productTitle ? t("msg.aboutProduct", { title: productTitle }) : t("msg.contactStoreHint")}</DialogDescription>
        </DialogHeader>
        <Label htmlFor="contact-body" className="sr-only">{t("msg.writeMessage")}</Label>
        <Textarea id="contact-body" rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("msg.contactStorePlaceholder")} />
        <FieldError>{err}</FieldError>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button
            loading={busy}
            onClick={() =>
              run(async () => {
                const r = await messagesApi.contactStore({ sellerId, productId, orderId, body: body.trim() });
                onOpenChange(false);
                setBody("");
                toast.success(t("msg.sent"));
                nav(`/account/messages/${r.id}`);
              })
            }
          >
            {t("msg.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SupportDialog({ open, onOpenChange, orderId, defaultSubject = "" }: { open: boolean; onOpenChange: (o: boolean) => void; orderId?: string; defaultSubject?: string }) {
  const nav = useNavigate();
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState("");
  const { busy, err, run } = useSubmit();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("msg.supportTitle")}</DialogTitle>
          <DialogDescription>{t("msg.supportHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="support-subject">{t("msg.subject")}</Label>
            <Input id="support-subject" maxLength={140} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="support-body">{t("msg.message")}</Label>
            <Textarea id="support-body" rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
        </div>
        <FieldError>{err}</FieldError>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button
            loading={busy}
            onClick={() =>
              run(async () => {
                const r = await messagesApi.contactSupport({ subject: subject.trim(), body: body.trim(), orderId });
                onOpenChange(false);
                setBody("");
                toast.success(t("msg.sent"));
                nav(`/account/messages/${r.id}`);
              })
            }
          >
            {t("msg.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Opens a dispute about one store's part of an order; Polka's team decides it. */
export function DisputeDialog({ open, onOpenChange, orderId, stores }: { open: boolean; onOpenChange: (o: boolean) => void; orderId: string; stores: { id: string; name: string }[] }) {
  const nav = useNavigate();
  const [sellerId, setSellerId] = useState(stores.length === 1 ? stores[0].id : "");
  const [reason, setReason] = useState("");
  const [body, setBody] = useState("");
  const { busy, err, setErr, run } = useSubmit();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("msg.disputeOpenTitle")}</DialogTitle>
          <DialogDescription>{t("msg.disputeOpenHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {stores.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="dispute-store">{t("msg.store")}</Label>
              <Select value={sellerId} onValueChange={setSellerId}>
                <SelectTrigger id="dispute-store"><SelectValue placeholder={t("msg.chooseStore")} /></SelectTrigger>
                <SelectContent>{stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="dispute-reason">{t("msg.reason")}</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="dispute-reason"><SelectValue placeholder={t("msg.chooseReason")} /></SelectTrigger>
              <SelectContent>{Object.entries(DISPUTE_REASON_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dispute-body">{t("msg.whatHappened")}</Label>
            <Textarea id="dispute-body" rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
        </div>
        <FieldError>{err}</FieldError>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button
            loading={busy}
            onClick={() => {
              if (!reason) return setErr(t("errors.choose_reason"));
              if (!sellerId) return setErr(t("errors.choose_store"));
              return run(async () => {
                const r = await messagesApi.openDispute(orderId, { sellerId, reason, body: body.trim() });
                onOpenChange(false);
                toast.success(t("msg.disputeOpened", { number: r.number }));
                nav(`/account/messages/${r.id}`);
              });
            }}
          >
            {t("msg.openDispute")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ReportDialog({ open, onOpenChange, targetType, targetId }: { open: boolean; onOpenChange: (o: boolean) => void; targetType: "product" | "review"; targetId: string }) {
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const { busy, err, setErr, run } = useSubmit();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{targetType === "product" ? t("report.productTitle") : t("report.reviewTitle")}</DialogTitle>
          <DialogDescription>{t("report.hint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="report-reason">{t("msg.reason")}</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="report-reason"><SelectValue placeholder={t("msg.chooseReason")} /></SelectTrigger>
              <SelectContent>{Object.entries(REPORT_REASON_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="report-comment">{t("report.comment")}</Label>
            <Textarea id="report-comment" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
        </div>
        <FieldError>{err}</FieldError>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button
            loading={busy}
            onClick={() => {
              if (!reason) return setErr(t("errors.choose_reason"));
              return run(async () => {
                await messagesApi.report({ targetType, targetId, reason, comment: comment.trim() });
                onOpenChange(false);
                setReason("");
                setComment("");
                toast.success(t("report.thanks"));
              });
            }}
          >
            {t("report.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
