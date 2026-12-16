import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo />
      <h1 className="text-2xl font-bold">Страница не найдена</h1>
      <p className="text-muted-foreground">Такой страницы нет или она переехала.</p>
      <Button asChild><Link to="/">Вернуться на маркетплейс</Link></Button>
    </div>
  );
}
