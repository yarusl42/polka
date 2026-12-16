import { Link, useParams } from "react-router-dom";
import { CheckCircle2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, ListSkeleton, OrderProgress } from "@/components/common";
import { ProductImage } from "@/components/ProductArt";
import { ordersApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { fmtDay, money } from "@/lib/utils";

export default function OrderSuccessPage() {
  const { id = "" } = useParams();
  const { data: o, error, loading } = useQuery(() => ordersApi.get(id), [id]);
  if (error) return <div className="container py-8"><ErrorState error={error} /></div>;
  if (loading || !o) return <div className="container py-8"><ListSkeleton /></div>;
  return (
    <div className="container max-w-2xl py-10">
      <div className="rounded-2xl border p-6 text-center md:p-10">
        <CheckCircle2 className="mx-auto h-16 w-16 text-success" />
        <h1 className="mt-4 text-2xl font-bold text-ink md:text-3xl">Спасибо, заказ оформлен!</h1>
        <p className="mt-2 text-muted-foreground">Заказ <b className="text-foreground">{o.number}</b> · оплачено {money(o.total)}, {o.payment.methodLabel}</p>
        <div className="mx-auto mt-6 max-w-md"><OrderProgress status={o.status} /></div>
        <div className="mt-6 flex items-start gap-3 rounded-xl bg-muted p-4 text-left">
          <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="text-sm">
            <p className="font-medium">Доставим в {o.pickupPoint.name} к {fmtDay(o.estimatedDelivery)}</p>
            <p className="text-muted-foreground">{o.pickupPoint.address}. Мы пришлём уведомление и покажем шестизначный код, когда заказ будет готов.</p>
          </div>
        </div>
        <div className="mt-6 flex justify-center gap-2 overflow-x-auto">
          {o.items.slice(0, 5).map((i) => <span key={i.id} className="h-16 w-14 shrink-0 overflow-hidden rounded-lg"><ProductImage src={i.image} alt={i.title} /></span>)}
        </div>
        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          <Button asChild size="lg"><Link to={`/account/orders/${o.id}`}>Отследить заказ</Link></Button>
          <Button asChild size="lg" variant="outline"><Link to="/">Продолжить покупки</Link></Button>
        </div>
      </div>
    </div>
  );
}
