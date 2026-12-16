import { createContext, useContext } from "react";
import type { PublicUser } from "@/lib/api";

export const SessionContext = createContext<{ user: PublicUser | null; loading: boolean }>({ user: null, loading: true });
export const useSession = () => useContext(SessionContext);
