import { Link } from "react-router-dom";
import { Heart } from "lucide-react";
import { ProductGrid } from "@/components/ProductCard";
import { EmptyState, ErrorState, GridSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { favoritesApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";

export default function FavoritesPage() {
  const { data, loading, error, refetch } = useQuery(() => favoritesApi.list(), []);
  return (
    <div className="container py-6">
      <h1 className="mb-5 text-2xl font-bold text-ink md:text-3xl">Избранное</h1>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {loading && <GridSkeleton count={5} />}
      {data && !data.length && <EmptyState icon={Heart} title="В избранном пока пусто" description="Нажмите на сердечко у товара, чтобы сохранить его здесь." action={<Button asChild><Link to="/catalog">Перейти в каталог</Link></Button>} />}
      {data && data.length > 0 && <ProductGrid items={data} />}
    </div>
  );
}
