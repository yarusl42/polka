import { t } from "@/i18n";
export const AXIS = { color: "color", size: "size", storage: "storage" } as const;
export const AXIS_LABEL: Record<string, string> = { color: t("variants.color"), size: t("variants.size"), storage: t("variants.storage") };
export const axisLabel = (axis: string) => AXIS_LABEL[axis] ?? axis;
