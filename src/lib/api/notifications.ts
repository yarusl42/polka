import { getDb } from "../db/storage";
import { mutate, request, requireUser } from "./core";

export const notificationsApi = {
  list: () => request(() => {
    const d = getDb();
    const u = d.users.find((x) => x.id === d.session.userId);
    if (!u) return { items: [], unread: 0 };
    const items = d.notifications.filter((n) => n.userId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 40);
    return { items, unread: d.notifications.filter((n) => n.userId === u.id && !n.read).length };
  }, { fast: true }),

  markRead: (id: string) =>
    mutate((d) => {
      const u = requireUser(d);
      const n = d.notifications.find((x) => x.id === id && x.userId === u.id);
      if (n) n.read = true;
    }),

  markAllRead: () =>
    mutate((d) => {
      const u = requireUser(d);
      d.notifications.filter((n) => n.userId === u.id).forEach((n) => (n.read = true));
    }),
};
