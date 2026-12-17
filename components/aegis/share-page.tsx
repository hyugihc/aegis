"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  EyeOff,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { formInputClass, formSelectClass } from "@/components/aegis/constants";
import { firebaseAuth } from "@/lib/firebase";
import {
  assertFirestoreAllowed,
  openQuotaGuardModal,
} from "@/lib/firebase-quota-guard";
import { useFirebaseQuotaGuard } from "@/lib/use-firebase-quota-guard";
import { recordFirestoreUsage } from "@/lib/firebase-usage-tracker";
import { type PortfolioData } from "@/lib/portfolio";
import { AegisLogo } from "@/components/aegis/aegis-logo";
import { usePortfolioContext } from "@/context/portfolio-context";
import { buildPublicSharePayload, type PublicSharePayload } from "@/lib/share-payload";

function tokenValue() {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function computeExpiresAt(duration: string): string | undefined {
  if (duration === "never") return undefined;
  const days = duration === "7d" ? 7 : duration === "30d" ? 30 : 90;
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

export function ShareManagerPage({
  data,
  onChange,
}: {
  data: PortfolioData;
  onChange: (next: PortfolioData) => void;
}) {
  const guard = useFirebaseQuotaGuard();
  const [label, setLabel] = useState("Read-only Portfolio");
  const [hideValues, setHideValues] = useState(false);
  const [expiry, setExpiry] = useState("never");
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [nowMs] = useState(() => Date.now());

  async function publishToApi(
    action: "publish" | "revoke" | "delete",
    token: string,
    payload?: PublicSharePayload,
  ) {
    const opType = action === "delete" ? "delete" : "write";
    assertFirestoreAllowed(opType, 1, `share:${action}`);

    const idToken = await firebaseAuth.currentUser?.getIdToken();
    if (!idToken) {
      throw new Error("Silakan login untuk mempublikasikan share link publik.");
    }
    const res = await fetch("/api/share", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action, token, payload }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      error?: string;
      storage?: string;
      quotaGuardBlocked?: boolean;
    };
    if (!res.ok) {
      throw new Error(json.error || "Gagal memproses share link.");
    }
    if (json.storage !== "local" && !json.quotaGuardBlocked) {
      recordFirestoreUsage(opType, 1, `share:${action}`);
    }
  }

  async function createToken() {
    const newToken = tokenValue();
    const createdAt = new Date().toISOString();
    const expiresAt = computeExpiresAt(expiry);
    const meta = {
      token: newToken,
      label: label.trim() || "Read-only Portfolio",
      createdAt,
      expiresAt,
      active: true,
      hideValues,
      lastPublishedAt: createdAt,
    };

    setBusyToken("creating");
    setStatusMsg(null);
    try {
      const ownerId = firebaseAuth.currentUser?.uid || firebaseAuth.currentUser?.email || "owner";
      const payload = buildPublicSharePayload(data, meta, ownerId);
      await publishToApi("publish", newToken, payload);

      onChange({
        ...data,
        shareTokens: [meta, ...data.shareTokens],
      });
      setStatusMsg({
        ok: true,
        text: "Share link aktif dan siap dibuka oleh siapa saja (termasuk mode incognito / tanpa login).",
      });
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Gagal membuat share link.",
      });
    } finally {
      setBusyToken(null);
    }
  }

  async function refreshTokenSnapshot(item: PortfolioData["shareTokens"][number]) {
    setBusyToken(item.token);
    setStatusMsg(null);
    try {
      const ownerId = firebaseAuth.currentUser?.uid || firebaseAuth.currentUser?.email || "owner";
      const payload = buildPublicSharePayload(data, item, ownerId);
      await publishToApi("publish", item.token, payload);
      const now = new Date().toISOString();
      onChange({
        ...data,
        shareTokens: data.shareTokens.map((t) =>
          t.token === item.token ? { ...t, lastPublishedAt: now } : t,
        ),
      });
      setStatusMsg({ ok: true, text: `Data snapshot pada link "${item.label}" berhasil diperbarui.` });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : "Gagal update share link." });
    } finally {
      setBusyToken(null);
    }
  }

  async function revoke(token: string) {
    setBusyToken(token);
    setStatusMsg(null);
    try {
      await publishToApi("revoke", token);
      onChange({
        ...data,
        shareTokens: data.shareTokens.map((item) => (item.token === token ? { ...item, active: false } : item)),
      });
      setStatusMsg({ ok: true, text: "Share link dicabut. Pengunjung tidak lagi bisa melihat data portofolio." });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : "Gagal mencabut share link." });
    } finally {
      setBusyToken(null);
    }
  }

  async function remove(token: string) {
    setBusyToken(token);
    setStatusMsg(null);
    try {
      await publishToApi("delete", token);
      onChange({ ...data, shareTokens: data.shareTokens.filter((item) => item.token !== token) });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : "Gagal menghapus share link." });
    } finally {
      setBusyToken(null);
    }
  }

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-300/80">
              Public Read-Only Snapshot
            </p>
            <h2 className="mt-1 text-xl font-semibold text-white">Share Portfolio</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Buat link read-only publik yang bisa dibuka tanpa login (aman: tanpa API key, catatan pribadi, atau email).
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <label className="text-xs font-medium text-zinc-400">
            Label Link
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className={formInputClass}
              placeholder="Contoh: Review Konsultan / Partner"
            />
          </label>
          <label className="text-xs font-medium text-zinc-400">
            Masa Berlaku
            <select value={expiry} onChange={(e) => setExpiry(e.target.value)} className={formSelectClass}>
              <option value="never">Tanpa batas (sampai dicabut)</option>
              <option value="7d">7 Hari</option>
              <option value="30d">30 Hari</option>
              <option value="90d">90 Hari</option>
            </select>
          </label>
          <div className="flex items-end">
            <label className="flex w-full items-center justify-between gap-3 rounded-md border border-white/10 bg-black/20 px-3 py-2.5 text-xs text-zinc-300 cursor-pointer">
              <span className="flex items-center gap-2">
                <EyeOff size={15} className="text-amber-300" />
                <span>Sembunyikan Nominal (Tampilkan % saja)</span>
              </span>
              <input
                type="checkbox"
                checked={hideValues}
                onChange={(e) => setHideValues(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
            </label>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            className="primary-button"
            onClick={createToken}
            disabled={busyToken !== null || guard.isBlocked}
          >
            {busyToken === "creating" ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />}
            Generate & Publish Share Link
          </button>
        </div>

        {guard.isBlocked ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
            <span>
              Mode Cache Saja / Quota Guard aktif: sinkronisasi share link ke Firestore dijeda untuk mencegah tagihan Blaze.
            </span>
            <button
              type="button"
              onClick={() => openQuotaGuardModal({ source: "Share Portfolio" })}
              className="rounded border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              Kelola Mode
            </button>
          </div>
        ) : null}

        {statusMsg ? (
          <div
            className={`mt-4 flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
              statusMsg.ok
                ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                : "border-rose-400/25 bg-rose-400/10 text-rose-100"
            }`}
          >
            <CheckCircle2 size={14} className="shrink-0" />
            <span>{statusMsg.text}</span>
          </div>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        <div className="divide-y divide-white/10">
          {data.shareTokens.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500">Belum ada share link aktif.</div>
          ) : null}
          {data.shareTokens.map((item) => {
            const href =
              typeof window === "undefined"
                ? `/share/${item.token}`
                : `${window.location.origin}/share/${item.token}`;
            const isExpired = Boolean(item.expiresAt && new Date(item.expiresAt).getTime() < nowMs);
            const isActive = item.active && !isExpired;
            return (
              <div
                key={item.token}
                className="flex flex-col gap-3 p-5 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-white">{item.label}</p>
                    <span className={isActive ? "badge badge-green" : "badge badge-muted"}>
                      {!item.active ? "Revoked" : isExpired ? "Expired" : "Active"}
                    </span>
                    {item.hideValues ? (
                      <span className="badge border-amber-400/30 bg-amber-400/10 text-amber-200">
                        % Only (Hidden Rp)
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 truncate text-xs font-mono text-zinc-400">{href}</p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Dibuat: {item.createdAt ? new Date(item.createdAt).toLocaleString("id-ID") : "-"}
                    {item.lastPublishedAt
                      ? ` • Disinkronkan: ${new Date(item.lastPublishedAt).toLocaleString("id-ID")}`
                      : ""}
                    {item.expiresAt
                      ? ` • Kadaluarsa: ${new Date(item.expiresAt).toLocaleDateString("id-ID")}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className="secondary-button"
                    onClick={() => {
                      navigator.clipboard.writeText(href);
                      setCopiedToken(item.token);
                      setTimeout(() => setCopiedToken(null), 2000);
                    }}
                  >
                    <Copy size={15} /> {copiedToken === item.token ? "Copied" : "Copy"}
                  </button>
                  {isActive ? (
                    <>
                      <a
                        href={`/share/${item.token}`}
                        target="_blank"
                        rel="noreferrer"
                        className="secondary-button"
                      >
                        <ExternalLink size={15} /> Preview
                      </a>
                      <button
                        className="secondary-button"
                        onClick={() => refreshTokenSnapshot(item)}
                        disabled={busyToken === item.token}
                        title="Perbarui data snapshot terbaru ke link ini"
                      >
                        {busyToken === item.token ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <RefreshCw size={15} />
                        )}
                        Sync Data
                      </button>
                      <button
                        className="secondary-button"
                        onClick={() => revoke(item.token)}
                        disabled={busyToken === item.token}
                      >
                        Revoke
                      </button>
                    </>
                  ) : null}
                  <button
                    className="secondary-button text-rose-300"
                    onClick={() => remove(item.token)}
                    disabled={busyToken === item.token}
                  >
                    <Trash2 size={15} /> Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

export function SharedPortfolioView({ token }: { token: string }) {
  const { formatDisplayCurrency } = usePortfolioContext();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [share, setShare] = useState<PublicSharePayload | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" });
        const json = (await res.json()) as {
          ok?: boolean;
          share?: PublicSharePayload;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !json.ok || !json.share) {
          setErrorMsg(json.error || "Share link tidak ditemukan atau sudah dicabut.");
          setShare(null);
        } else {
          setShare(json.share);
        }
      } catch {
        if (active) setErrorMsg("Gagal memuat data portofolio publik.");
      } finally {
        if (active) setLoading(false);
      }
    }
    if (token) void load();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <main className="min-h-screen bg-[var(--background)] p-6 text-[var(--foreground)]">
        <Card className="mx-auto mt-20 max-w-lg p-8 text-center">
          <Loader2 className="mx-auto h-7 w-7 animate-spin text-amber-400" />
          <h1 className="mt-4 text-xl font-semibold text-white">Memuat share link</h1>
          <p className="mt-2 text-sm text-zinc-500">Aegis sedang mengambil ringkasan portofolio read-only.</p>
        </Card>
      </main>
    );
  }

  if (errorMsg || !share) {
    return (
      <main className="min-h-screen bg-[var(--background)] p-6 text-[var(--foreground)]">
        <Card className="mx-auto mt-20 max-w-lg p-8 text-center">
          <h1 className="text-xl font-semibold text-white">Share link tidak aktif</h1>
          <p className="mt-2 text-sm text-zinc-500">
            {errorMsg || "Token read-only ini tidak ditemukan atau sudah dicabut."}
          </p>
        </Card>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[var(--background)] p-4 text-[var(--foreground)] sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <AegisLogo variant="horizontal" animated={false} className="mb-2 h-8" />
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
              <ShieldCheck size={12} /> Read-Only Shared View
            </div>
            <h1 className="mt-2 bg-gradient-to-r from-amber-100 via-amber-400 to-amber-600 bg-clip-text text-2xl font-semibold text-transparent">
              {share.label}
            </h1>
            <p className="mt-1 text-xs text-zinc-500">
              Oleh {share.ownerName} • Diperbarui {new Date(share.updatedAt).toLocaleString("id-ID")}
            </p>
          </div>
          {share.hideValues ? (
            <span className="badge border-amber-400/30 bg-amber-400/10 text-amber-200 self-start">
              Mode Privasi: Nominal Disembunyikan
            </span>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-5">
            <p className="text-xs uppercase tracking-wider text-zinc-500">Total Valuasi</p>
            <p className="mt-3 text-2xl font-semibold text-amber-100">
              {share.hideValues || share.totalValue === null || share.totalValue === undefined
                ? "Hidden (Mode %)"
                : formatDisplayCurrency(share.totalValue)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs uppercase tracking-wider text-zinc-500">Snapshot Terakhir</p>
            <p className="mt-3 text-2xl font-semibold text-white">{share.snapshotDate || "-"}</p>
          </Card>
          <Card className="p-5">
            <p className="text-xs uppercase tracking-wider text-zinc-500">Active Holdings</p>
            <p className="mt-3 text-2xl font-semibold text-white">{share.holdingsCount}</p>
          </Card>
          <Card className="p-5">
            <p className="text-xs uppercase tracking-wider text-zinc-500">Risk Score</p>
            <p className="mt-3 text-2xl font-semibold text-white">
              {share.riskScore !== null && share.riskScore !== undefined
                ? `${share.riskScore.toFixed(2)}/5`
                : "-"}
            </p>
            {share.riskLabel ? <p className="mt-1 text-xs text-zinc-500">{share.riskLabel}</p> : null}
          </Card>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="font-semibold text-white">Alokasi Kategori</h2>
            <div className="mt-4 space-y-3">
              {share.categoryBreakdown.map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-200">{item.name}</span>
                    <span className="text-zinc-400 tabular-nums">
                      {item.percentage}%
                      {!share.hideValues && typeof item.value === "number"
                        ? ` • ${formatDisplayCurrency(item.value)}`
                        : ""}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500"
                      style={{ width: `${Math.min(100, Math.max(2, item.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="font-semibold text-white">Distribusi Platform</h2>
            <div className="mt-4 space-y-3">
              {share.platformBreakdown.map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-200">{item.name}</span>
                    <span className="text-zinc-400 tabular-nums">
                      {item.percentage}%
                      {!share.hideValues && typeof item.value === "number"
                        ? ` • ${formatDisplayCurrency(item.value)}`
                        : ""}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500"
                      style={{ width: `${Math.min(100, Math.max(2, item.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="border-b border-white/10 px-5 py-4 font-semibold text-white">Top Holdings</div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-b border-white/10 text-xs uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-5 py-3 text-left">Asset</th>
                  <th className="px-3 py-3 text-left">Platform</th>
                  <th className="px-3 py-3 text-left">Category</th>
                  <th className="px-3 py-3 text-right">Share</th>
                  {!share.hideValues ? <th className="px-5 py-3 text-right">Value</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {share.topHoldings.map((row, idx) => (
                  <tr key={`${row.asset}-${idx}`}>
                    <td className="px-5 py-3 font-medium text-white">
                      {row.asset}
                      {row.symbol && row.symbol !== row.asset ? (
                        <span className="ml-2 text-xs text-zinc-500">{row.symbol}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-zinc-400">{row.platform}</td>
                    <td className="px-3 py-3 text-zinc-400">{row.category}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-zinc-300">{row.percentage}%</td>
                    {!share.hideValues ? (
                      <td className="px-5 py-3 text-right tabular-nums text-amber-100">
                        {typeof row.value === "number" ? formatDisplayCurrency(row.value) : "-"}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </main>
  );
}
