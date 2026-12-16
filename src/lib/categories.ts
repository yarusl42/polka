import { t } from "@/i18n";
export const CATEGORY_LABEL: Record<string, string> = {
  electronics: t("categories.electronics"),
  clothing: t("categories.clothing"),
  shoes: t("categories.shoes"),
  home: t("categories.homeInterior"),
  beauty: t("categories.beauty"),
  sports: t("categories.sportsOutdoors"),
  accessories: t("categories.accessories"),
  toys: t("categories.toys"),
  grocery: t("categories.groceries"),
  books: t("categories.books"),
};

export const categoryName = (slugOrId: string | undefined) => {
  const slug = (slugOrId ?? "").replace(/^c_/, "");
  return CATEGORY_LABEL[slug] ?? slug;
};
