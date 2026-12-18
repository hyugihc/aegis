"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { usePortfolioContext } from "@/context/portfolio-context";
import { SettingsPage, type SettingsTab } from "@/components/aegis/settings-page";

const validTabs = new Set<SettingsTab>([
  "general",
  "masters",
  "backup",
  "quota",
  "prices",
  "ai",
  "mcp",
  "share",
  "account",
]);

function SettingsContent() {
  const { data, setData, user } = usePortfolioContext();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") as SettingsTab | null;
  const initialTab = rawTab && validTabs.has(rawTab) ? rawTab : "general";

  return (
    <SettingsPage
      key={initialTab}
      data={data}
      onChange={setData}
      userId={user?.email || user?.uid}
      initialTab={initialTab}
    />
  );
}

export default function SettingsRoute() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-zinc-400">Loading settings...</div>}>
      <SettingsContent />
    </Suspense>
  );
}
