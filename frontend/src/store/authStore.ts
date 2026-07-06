"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import Cookies from "js-cookie";
import { User, AuthState } from "@/types";

interface AuthStore extends AuthState {
  login: (token: string, user: User) => void;
  logout: () => void;
  setUser: (user: User) => void;
  setLoading: (loading: boolean) => void;
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,

      login: (token: string, user: User) => {
        // secure:true only works on HTTPS — use false for HTTP deployments
        const isHttps = typeof window !== "undefined" && window.location.protocol === "https:";
        // No `expires` — a session cookie, cleared when the browser closes.
        // The token itself is valid for JWT_EXPIRES_IN (see backend/.env), so
        // it survives page refreshes within the same browser session.
        Cookies.set("auth_token", token, { secure: isHttps, sameSite: "lax" });
        set({ token, user, isAuthenticated: true, isLoading: false });
      },

      logout: () => {
        Cookies.remove("auth_token");
        set({ user: null, token: null, isAuthenticated: false });
      },

      setUser: (user: User) => set({ user }),

      setLoading: (isLoading: boolean) => set({ isLoading }),
    }),
    {
      name: "eglobe-auth",
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
