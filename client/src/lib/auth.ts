"use client";

import { useCallback, useEffect, useState } from "react";
import api from "./api";

export type AdminUser = {
  id: number;
  name: string;
  email: string;
  needsPasswordChange: boolean;
};

export const adminPath = process.env.NEXT_PUBLIC_ADMIN_URI_PATH || "admin";
export const adminUrl = (path = "") => `/${adminPath}/admin${path}`;

export async function signIn(email: string, password: string, remember = false): Promise<AdminUser> {
  const { data } = await api.post("/auth/login", { email, password, remember });

  return data.obj.user;
}

export async function signOut(): Promise<void> {
  await api.post("/auth/logout");
}

export async function currentUser(): Promise<AdminUser | null> {
  try {
    const { data } = await api.get("/auth/session");

    return data.obj.user;
  } catch {
    return null;
  }
}

/** The signed-in admin, or null once the check finds nobody signed in. */
export function useSession() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isPending, setPending] = useState(true);

  const refresh = useCallback(async () => {
    setUser(await currentUser());
    setPending(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the session once on mount
    void refresh();
  }, [refresh]);

  return { user, isPending, refresh };
}
