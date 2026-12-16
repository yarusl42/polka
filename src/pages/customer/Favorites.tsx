import { Link } from "react-router-dom";
import { Heart } from "lucide-react";
import { ProductGrid } from "@/components/ProductCard";
import { EmptyState, ErrorState, GridSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { favoritesApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { t } from "@/i18n";

export default function FavoritesPage() {
  const { data, loading, error, refetch } = useQuery(() => favoritesApi.list(), []);
  return (
    <div className="container py-6">
      <h1 className="mb-5 text-2xl font-bold text-ink md:text-3xl">{t("customer.favorites.favorites")}</h1>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {loading && <GridSkeleton count={5} />}
      {data && !data.length && <EmptyState icon={Heart} title={t("customer.favorites.noFavoritesYet")} description={t("customer.favorites.tapHeartProductSave")} action={<Button asChild><Link to="/catalog">{t("customer.favorites.goCatalog")}</Link></Button>} />}
      {data && data.length > 0 && <ProductGrid items={data} />}
    </div>
  );
}
