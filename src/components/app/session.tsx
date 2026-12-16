import { createContext, useContext } from "react";
import type { PublicUser } from "@/lib/api";

export interface SessionState {
  user: PublicUser | null;
  loading: boolean;
  /** Set the signed-in user right after sign in / sign up / sign out, without waiting for a refetch. */
  setUser: (u: PublicUser | null) => void;
}

export const SessionContext = createContext<SessionState>({ user: null, loading: true, setUser: () => undefined });
export const useSession = () => useContext(SessionContext);

/** Where each workspace lives and whether the user can use it yet. */
export type StoreState = "none" | "onboarding" | "pending_review" | "active" | "suspended";
export type PointState = "none" | "onboarding" | "pending_review" | "active" | "paused" | "suspended";

export function storeState(u: PublicUser | null): StoreState {
  if (!u?.store) return "none";
  return u.store.status as StoreState;
}
export function pointState(u: PublicUser | null): PointState {
  if (!u?.pickupPoint) return "none";
  return u.pickupPoint.status as PointState;
}
