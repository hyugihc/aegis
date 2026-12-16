"use client";

import { useSyncExternalStore } from "react";
import {
  getQuotaGuardSnapshot,
  getServerQuotaGuardSnapshot,
  subscribeQuotaGuard,
  type QuotaGuardStatus,
} from "@/lib/firebase-quota-guard";

export function useFirebaseQuotaGuard(): QuotaGuardStatus {
  return useSyncExternalStore(
    subscribeQuotaGuard,
    getQuotaGuardSnapshot,
    getServerQuotaGuardSnapshot,
  );
}
