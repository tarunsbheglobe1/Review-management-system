"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSuperAdminStore } from "@/store/superAdminStore";

export default function SuperAdminIndex() {
  const router = useRouter();
  const { isAuthenticated } = useSuperAdminStore();
  useEffect(() => {
    router.replace(isAuthenticated ? "/superadmin/dashboard" : "/superadmin/login");
  }, [isAuthenticated, router]);
  return null;
}
