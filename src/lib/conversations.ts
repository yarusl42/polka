import { t } from "@/i18n";

/** Labels for dispute and report reasons (server: DISPUTE_REASONS, REPORT_REASONS). */
export const DISPUTE_REASON_LABEL: Record<string, string> = {
  not_received: t("msg.reason.notReceived"),
  not_as_described: t("msg.reason.notAsDescribed"),
  damaged: t("msg.reason.damaged"),
  wrong_item: t("msg.reason.wrongItem"),
  refund_missing: t("msg.reason.refundMissing"),
  other: t("msg.reason.other"),
};

export const REPORT_REASON_LABEL: Record<string, string> = {
  counterfeit: t("report.reason.counterfeit"),
  prohibited: t("report.reason.prohibited"),
  misleading: t("report.reason.misleading"),
  offensive: t("report.reason.offensive"),
  spam: t("report.reason.spam"),
  other: t("report.reason.other"),
};

export const KIND_LABEL: Record<string, string> = {
  store: t("msg.kind.store"),
  support: t("msg.kind.support"),
  dispute: t("msg.kind.dispute"),
};

export const CONVERSATION_STATUS_LABEL: Record<string, string> = {
  open: t("msg.status.open"),
  closed: t("msg.status.closed"),
  resolved: t("msg.status.resolved"),
};
