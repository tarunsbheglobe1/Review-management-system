import { create } from "zustand";
import { persist } from "zustand/middleware";
import Cookies from "js-cookie";

interface SuperAdminUser {
  id:        string;
  email:     string;
  name:      string;
  lastLogin: string | null;
}

interface SuperAdminStore {
  superAdmin:      SuperAdminUser | null;
  token:           string | null;
  isAuthenticated: boolean;

  login:   (token: string, admin: SuperAdminUser) => void;
  logout:  () => void;
  setAdmin:(admin: SuperAdminUser) => void;
}

export const useSuperAdminStore = create<SuperAdminStore>()(
  persist(
    (set) => ({
      superAdmin:      null,
      token:           null,
      isAuthenticated: false,

      login: (token, admin) => {
        Cookies.set("sa_token", token, {
          expires: 0.5, // 12 hours
          secure:  window.location.protocol === "https:",
          sameSite: "lax",
        });
        set({ superAdmin: admin, token, isAuthenticated: true });
      },

      logout: () => {
        Cookies.remove("sa_token");
        set({ superAdmin: null, token: null, isAuthenticated: false });
      },

      setAdmin: (admin) => set({ superAdmin: admin }),
    }),
    {
      name:    "eglobe-superadmin",
      partialize: (s) => ({ superAdmin: s.superAdmin, token: s.token, isAuthenticated: s.isAuthenticated }),
    }
  )
);
