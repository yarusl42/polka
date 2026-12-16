import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { LogOut, Pause, Play, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, ConfirmAction, ErrorState, ListSkeleton } from "@/components/common";
import { authApi, pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { fmtDate } from "@/lib/utils";
import { PayoutForm, PointHoursForm, PointLocationForm } from "@/pages/onboarding/forms";
import { Card, ReviewRow } from "@/pages/onboarding/Shell";
import { InviteCode, hoursSummary } from "@/pages/onboarding/PointOnboarding";
import { t } from "@/i18n";

export default function PickupSettings() {
  const nav = useNavigate();
  const { user, setUser } = useSession();
  const { data: p, loading, error, refetch } = useQuery(() => pickupApi.point(), []);
  const { data: members } = useQuery(() => pickupApi.members(), []);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !p) return <ListSkeleton rows={6} />;
  const owner = p.role === "owner";
  const saved = () => toast.success(t("pickup.settings.changesSaved"));
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t("pickup.settings.pointSettings")}</h1>
          <p className="text-sm text-muted-foreground">{t("pickup.settings.openSince", { name: p.name, value: p.activatedAt ? fmtDate(p.activatedAt) : "" })}</p>
        </div>
        <Badge tone={p.status === "active" ? "success" : "warning"} dot>{p.status === "active" ? t("pickup.settings.acceptingOrders") : t("pickup.settings.paused")}</Badge>
      </div>

      {owner && (
        <Card title={t("pickup.settings.acceptingNewOrders")} description={p.status === "active" ? t("pickup.settings.pointShownCustomersCheckout") : t("pickup.settings.pointHiddenCheckoutOrders")}>
          {p.status === "active" ? (
            <ConfirmAction
              trigger={<Button variant="outline"><Pause /> {" "}{t("pickup.settings.pause")}</Button>}
              title={t("pickup.settings.pausePoint")}
              description={t("pickup.settings.newCustomersNotAble")}
              confirmLabel={t("pickup.settings.pause2")}
              onConfirm={async () => { await pickupApi.setStatus("paused"); setUser(await authApi.me()); toast.success(t("pickup.settings.pointPaused")); }}
            />
          ) : (
            <Button onClick={async () => { await pickupApi.setStatus("active"); setUser(await authApi.me()); toast.success(t("pickup.settings.pointAcceptingOrdersAgain")); }}><Play /> {" "}{t("pickup.settings.resumeAccepting")}</Button>
          )}
        </Card>
      )}

      <Card title={t("pickup.settings.team")} description={t("pickup.settings.staffReceiveParcelsHand")}>
        <ul className="divide-y">
          {members?.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <Avatar name={m.name} color={m.avatarColor} className="h-9 w-9 text-xs" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.name}{m.id === user?.id && t("pickup.settings.you")}</p>
                <p className="truncate text-xs text-muted-foreground">{m.email} · {m.role === "owner" ? t("pickup.settings.owner") : t("pickup.settings.operator")}</p>
              </div>
              {owner && m.role !== "owner" && (
                <ConfirmAction
                  trigger={<Button size="icon-sm" variant="ghost" aria-label={t("pickup.settings.remove", { name: m.name })}><Trash2 /></Button>}
                  title={t("pickup.settings.removeTeam", { name: m.name })}
                  description={t("pickup.settings.staffMemberLoseAccess")}
                  confirmLabel={t("pickup.settings.delete")}
                  destructive
                  onConfirm={async () => { await pickupApi.removeMember(m.id); toast.success(t("pickup.settings.staffMemberRemoved")); }}
                />
              )}
            </li>
          ))}
        </ul>
        {owner && p.inviteCode && (
          <div className="mt-4 rounded-xl bg-muted/60 p-4">
            <p className="text-sm font-medium">{t("pickup.settings.inviteCode")}</p>
            <p className="mb-3 text-xs text-muted-foreground">{t("pickup.settings.staffMemberSignsUp")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <InviteCode code={p.inviteCode} />
              <ConfirmAction
                trigger={<Button variant="ghost" size="sm"><RefreshCw /> {" "}{t("pickup.settings.newCode")}</Button>}
                title={t("pickup.settings.createNewCode")}
                description={t("pickup.settings.oldCodeStopWorking")}
                confirmLabel={t("pickup.settings.create")}
                onConfirm={async () => { await pickupApi.regenerateInvite(); toast.success(t("pickup.settings.newCodeCreated")); }}
              />
            </div>
          </div>
        )}
        {!owner && (
          <ConfirmAction
            trigger={<Button variant="outline" className="mt-4 text-destructive hover:text-destructive"><LogOut /> {" "}{t("pickup.settings.leavePoint")}</Button>}
            title={t("pickup.settings.leavePickupPoint")}
            description={t("pickup.settings.loseAccessPointDashboard")}
            confirmLabel={t("pickup.settings.leave")}
            destructive
            onConfirm={async () => { await pickupApi.leave(); setUser(await authApi.me()); nav("/"); }}
          />
        )}
      </Card>

      {owner ? (
        <>
          <Card title={t("pickup.settings.addressContacts")}>
            <PointLocationForm key={`l-${p.name}`} initial={p} submitLabel={t("pickup.settings.save")} onSubmit={(d) => pickupApi.saveSection("location", d).then(saved)} />
          </Card>
          <Card title={t("pickup.settings.openingHoursStorage")}>
            <PointHoursForm initial={p} submitLabel={t("pickup.settings.save")} onSubmit={(d) => pickupApi.saveSection("hours", d).then(saved)} />
          </Card>
          <Card title={t("pickup.settings.businessPayouts")}>
            <PayoutForm key={`p-${p.payoutAccountLast4}`} withLegal initial={p} submitLabel={t("pickup.settings.save")} onSubmit={(d) => pickupApi.saveSection("business", d).then(saved)} />
          </Card>
        </>
      ) : (
        <Card title={t("pickup.settings.aboutPoint")}>
          <dl className="divide-y">
            <ReviewRow label={t("pickup.settings.address")} value={`${p.city}, ${p.address}`} />
            <ReviewRow label={t("pickup.settings.phone")} value={p.phone} />
            <ReviewRow label={t("pickup.settings.openingHours")} value={hoursSummary(p)} />
            <ReviewRow label={t("pickup.settings.storage")} value={t("pickup.settings.other", { count: p.storageDays })} />
          </dl>
        </Card>
      )}
    </div>
  );
}
