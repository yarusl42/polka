import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common";
import { t } from "@/i18n";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo />
      <h1 className="text-2xl font-bold">{t("notFound.pageNotFound")}</h1>
      <p className="text-muted-foreground">{t("notFound.pageDoesNotExist")}</p>
      <Button asChild><Link to="/">{t("notFound.backMarketplace")}</Link></Button>
    </div>
  );
}
