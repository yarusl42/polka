import type { AppNotification } from "../types";
import { http } from "./http";

export const notificationsApi = {
  list: () => http.get<AppNotification[]>("/notifications").then((items) => ({ items, unread: items.filter((n) => !n.read).length })),
  markRead: (id: string) => http.post(`/notifications/${id}/read`),
  markAllRead: () => http.post("/notifications/read-all"),
};
