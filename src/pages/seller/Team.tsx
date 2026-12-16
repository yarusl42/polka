import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { RefreshCw, UserMinus, Users } from "lucide-react";
import { Avatar, ConfirmAction, ErrorState, ListSkeleton, PageHeader } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Inbox } from "@/components/messages/Inbox";
import { authApi, sellerApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { fmtDate } from "@/lib/utils";
import { Card, OnboardingShell } from "@/pages/onboarding/Shell";
import { Field } from "@/pages/onboarding/forms";
import { InviteCode } from "@/pages/onboarding/PointOnboarding";
import { t } from "@/i18n";

/** Owner: invite code and members. Staff: the member list and a way to leave. */
export function SellerTeam() {
  const { user, setUser } = useSession();
  const nav = useNavigate();
  const { data: store } = useQuery(() => sellerApi.store(), []);
  const { data: members, loading, error, refetch } = useQuery(() => sellerApi.members(), []);
  const owner = store?.role === "owner";
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title={t("team.title")} description={owner ? t("team.ownerHint") : t("team.staffHint")} />
      {owner && store?.inviteCode && (
        <Card title={t("team.inviteTitle")} description={t("team.inviteHint")}>
          <InviteCode code={store.inviteCode} />
          <p className="mt-3 text-sm text-muted-foreground">{t("team.inviteHow", { link: `${window.location.origin}/seller/join` })}</p>
          <ConfirmAction
            trigger={<Button variant="link" size="sm" className="mt-2 px-0"><RefreshCw /> {t("team.newCode")}</Button>}
            title={t("team.newCodeTitle")}
            description={t("team.newCodeHint")}
            confirmLabel={t("team.newCode")}
            onConfirm={async () => {
              await sellerApi.newInviteCode();
              toast.success(t("team.newCodeDone"));
            }}
          />
        </Card>
      )}
      <Card title={t("team.members")}>
        {loading || !members ? <ListSkeleton rows={2} /> : (
          <ul className="divide-y">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-3">
                <Avatar name={m.name} color={m.avatarColor} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{m.name}{m.id === user?.id ? ` ${t("team.you")}` : ""}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.email} · {t("team.since", { date: fmtDate(m.createdAt) })}</p>
                </div>
                <Badge tone={m.role === "owner" ? "brand" : "neutral"}>{m.role === "owner" ? t("team.owner") : t("team.staff")}</Badge>
                {owner && m.role === "staff" && (
                  <ConfirmAction
                    trigger={<Button variant="ghost" size="icon" aria-label={t("team.remove", { name: m.name })}><UserMinus /></Button>}
                    title={t("team.remove", { name: m.name })}
                    description={t("team.removeHint")}
                    confirmLabel={t("team.removeConfirm")}
                    destructive
                    onConfirm={async () => {
                      await sellerApi.removeMember(m.id);
                      toast.success(t("team.removed", { name: m.name }));
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">{t("team.rights")}</p>
      </Card>
      {!owner && store && (
        <ConfirmAction
          trigger={<Button variant="outline" className="text-destructive hover:text-destructive">{t("team.leave")}</Button>}
          title={t("team.leaveTitle", { store: store.name })}
          description={t("team.leaveHint")}
          confirmLabel={t("team.leave")}
          destructive
          onConfirm={async () => {
            await sellerApi.leave();
            setUser(await authApi.me());
            nav("/");
          }}
        />
      )}
    </div>
  );
}

export function SellerMessages() {
  return <Inbox scope="seller" basePath="/seller/messages" title={t("msg.storeMessages")} emptyTitle={t("msg.emptyStore")} emptyText={t("msg.emptyStoreHint")} />;
}

/** A shopper joins a store's team with the owner's invite code. */
export function JoinStorePage() {
  const nav = useNavigate();
  const { user, setUser } = useSession();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (user?.store) {
    return (
      <OnboardingShell title={t("team.alreadyMember")}>
        <Card>
          <p>{t("team.alreadyMemberText", { name: user.store.name })}</p>
          <Button asChild className="mt-4"><Link to="/seller">{t("team.go")}</Link></Button>
        </Card>
      </OnboardingShell>
    );
  }
  return (
    <OnboardingShell title={t("team.joinTitle")} subtitle={t("team.joinHint")}>
      <Card>
        <form
          noValidate
          className="max-w-sm space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (code.trim().length < 4) return setErr(t("team.enterCode"));
            setBusy(true);
            setErr("");
            try {
              const s = await sellerApi.join(code.trim());
              setUser(await authApi.me());
              toast.success(t("team.joined", { name: s.name }));
              nav("/seller", { replace: true });
            } catch (er) {
              setErr((er as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field id="store-code" label={t("team.inviteCode")} error={err}>
            <Input id="store-code" dir="ltr" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} className="h-12 font-mono text-xl tracking-[0.2em]" aria-invalid={!!err} autoFocus />
          </Field>
          <Button type="submit" size="lg" loading={busy}><Users /> {t("team.join")}</Button>
        </form>
      </Card>
    </OnboardingShell>
  );
}
