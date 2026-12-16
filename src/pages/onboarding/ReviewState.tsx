import { Link } from "react-router-dom";
import { Clock3, FileText, MessageSquareWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AppDocument } from "@/lib/types";
import { fmtDate } from "@/lib/utils";
import { Card } from "./Shell";
import { t } from "@/i18n";

/** Shown after an application is sent: Polka's team checks the documents before the store or point goes live. */
export function UnderReview({ kind, submittedAt, documents }: { kind: "store" | "point"; submittedAt?: string; documents: AppDocument[] }) {
  return (
    <Card>
      <div className="flex flex-col items-start gap-4">
        <Clock3 className="h-12 w-12 text-amber-500" />
        <div>
          <p className="text-lg font-semibold">{t("review.sentTitle")}</p>
          <p className="mt-1 max-w-xl text-muted-foreground">{kind === "store" ? t("review.sentStoreText") : t("review.sentPointText")}</p>
          {submittedAt && <p className="mt-2 text-sm text-muted-foreground">{t("review.submittedOn", { date: fmtDate(submittedAt, true) })}</p>}
        </div>
        {documents.length > 0 && (
          <ul className="space-y-1 text-sm" aria-label={t("review.documents")}>
            {documents.map((d) => (
              <li key={d.id} className="flex items-center gap-2"><FileText className="h-4 w-4 text-muted-foreground" /><a className="hover:underline" href={d.url} target="_blank" rel="noreferrer">{d.fileName}</a></li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link to="/account/messages">{t("review.questions")}</Link></Button>
          <Button asChild variant="ghost"><Link to="/">{t("review.backToShop")}</Link></Button>
        </div>
      </div>
    </Card>
  );
}

/** The admin's note after an application was sent back for changes. */
export function ReviewNoteBanner({ note }: { note: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
      <MessageSquareWarning className="h-5 w-5 shrink-0" />
      <div>
        <p className="font-semibold">{t("review.changesRequested")}</p>
        <p className="mt-0.5 whitespace-pre-wrap">{note}</p>
        <p className="mt-1 text-amber-800/80">{t("review.changesRequestedHint")}</p>
      </div>
    </div>
  );
}

/** The workspace of a suspended store or pickup point: nothing works until Polka reactivates it. */
export function SuspendedNotice({ kind, name, note }: { kind: "store" | "point"; name: string; note?: string | null }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <Card>
        <div className="space-y-3">
          <MessageSquareWarning className="h-10 w-10 text-destructive" />
          <p className="text-lg font-semibold">{kind === "store" ? t("review.storeSuspendedTitle", { name }) : t("review.pointSuspendedTitle", { name })}</p>
          {note && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{note}</p>}
          <p className="text-sm text-muted-foreground">{t("review.suspendedHint")}</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link to="/account/messages">{t("review.contactSupport")}</Link></Button>
            <Button asChild variant="ghost"><Link to="/">{t("review.backToShop")}</Link></Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
