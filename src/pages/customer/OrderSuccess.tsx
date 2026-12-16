import { Link, useParams } from "react-router-dom";
import { CheckCircle2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, ListSkeleton, OrderProgress } from "@/components/common";
import { ProductImage } from "@/components/ProductArt";
import { ordersApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { fmtDay, money } from "@/lib/utils";
import { t } from "@/i18n";

export default function OrderSuccessPage() {
  const { id = "" } = useParams();
  const { data: o, error, loading } = useQuery(() => ordersApi.get(id), [id]);
  if (error) return <div className="container py-8"><ErrorState error={error} /></div>;
  if (loading || !o) return <div className="container py-8"><ListSkeleton /></div>;
  return (
    <div className="container max-w-2xl py-10">
      <div className="rounded-2xl border p-6 text-center md:p-10">
        <CheckCircle2 className="mx-auto h-16 w-16 text-success" />
        <h1 className="mt-4 text-2xl font-bold text-ink md:text-3xl">{t("customer.orderSuccess.thankOrderPlaced")}</h1>
        <p className="mt-2 text-muted-foreground">{t("customer.orderSuccess.order")}{" "}<b className="text-foreground">{o.number}</b> {" "}{t("customer.orderSuccess.paid", { total: money(o.total), methodLabel: o.payment.methodLabel })}</p>
        <div className="mx-auto mt-6 max-w-md"><OrderProgress status={o.status} /></div>
        <div className="mt-6 flex items-start gap-3 rounded-xl bg-muted p-4 text-start">
          <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="text-sm">
            <p className="font-medium">{t("customer.orderSuccess.weDeliver", { name: o.pickupPoint.name, estimatedDelivery: fmtDay(o.estimatedDelivery) })}</p>
            <p className="text-muted-foreground">{t("customer.orderSuccess.weNotifyShowSix", { address: o.pickupPoint.address })}</p>
          </div>
        </div>
        <div className="mt-6 flex justify-center gap-2 overflow-x-auto">
          {o.items.slice(0, 5).map((i) => <span key={i.id} className="h-16 w-14 shrink-0 overflow-hidden rounded-lg"><ProductImage src={i.image} alt={i.title} /></span>)}
        </div>
        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          <Button asChild size="lg"><Link to={`/account/orders/${o.id}`}>{t("customer.orderSuccess.trackOrder")}</Link></Button>
          <Button asChild size="lg" variant="outline"><Link to="/">{t("customer.orderSuccess.continueShopping")}</Link></Button>
        </div>
      </div>
    </div>
  );
}
