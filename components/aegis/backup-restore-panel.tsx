"use client";

import { useEffect, useRef, useState, type SetStateAction } from "react";
import {
  Archive,
  CheckCircle2,
  Cloud,
  Download,
  FileJson,
  FileSpreadsheet,
  History,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { download } from "@/components/aegis/client-utils";
import {
  exportFullAccountJson,
  exportFullAccountZip,
  mergePortfolioBackup,
  parseAccountBackupFile,
  type AegisFullBackupV1,
} from "@/lib/account-backup";
import {
  createCloudBackup,
  deleteCloudBackup,
  listCloudBackups,
  loadCloudBackup,
  type CloudBackupMeta,
} from "@/lib/firestore-portfolio";
import {
  isQuotaGuardError,
  openQuotaGuardModal,
} from "@/lib/firebase-quota-guard";
import { useFirebaseQuotaGuard } from "@/lib/use-firebase-quota-guard";
import type { PortfolioData } from "@/lib/portfolio";

const BACKUP_LIST_CACHE_TTL_MS = 5 * 60_000;
const cloudBackupListCache = new Map<string, { items: CloudBackupMeta[]; fetchedAt: number }>();

function getCachedCloudBackups(userId: string): CloudBackupMeta[] | null {
  const cached = cloudBackupListCache.get(userId);
  if (!cached) return null;
  if (Date.now() - cached.fetchedAt >= BACKUP_LIST_CACHE_TTL_MS) return null;
  return cached.items;
}

function setCachedCloudBackups(userId: string, items: CloudBackupMeta[]) {
  cloudBackupListCache.set(userId, { items, fetchedAt: Date.now() });
}

function invalidateCachedCloudBackups(userId: string) {
  cloudBackupListCache.delete(userId);
}

export function BackupRestorePanel({
  data,
  onChange,
  userId,
}: {
  data: PortfolioData;
  onChange: (next: SetStateAction<PortfolioData>) => void;
  userId?: string;
}) {
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [exporting, setExporting] = useState<"zip" | "json" | null>(null);
  const [exportStatus, setExportStatus] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedImport, setParsedImport] = useState<{
    backup: AegisFullBackupV1;
    sourceType: "zip" | "json";
    filename: string;
  } | null>(null);
  const [importMode, setImportMode] = useState<"replace" | "merge">("replace");
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<{ ok?: boolean; message?: string } | null>(null);

  const [cloudBackups, setCloudBackups] = useState<CloudBackupMeta[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [backupLabel, setBackupLabel] = useState("");
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const guard = useFirebaseQuotaGuard();
  const isSignedIn = Boolean(userId && userId !== "anonymous");

  async function refreshCloudBackups(force = true) {
    if (!isSignedIn || !userId || guard.isBlocked) return;
    if (!force) {
      const cached = getCachedCloudBackups(userId);
      if (cached) {
        setCloudBackups(cached);
        return;
      }
    }
    setLoadingBackups(true);
    try {
      const list = await listCloudBackups(userId);
      setCachedCloudBackups(userId, list);
      setCloudBackups(list);
    } catch (err) {
      if (!isQuotaGuardError(err)) {
        console.warn("Failed to list cloud backups:", err);
      }
    } finally {
      setLoadingBackups(false);
    }
  }

  useEffect(() => {
    if (!isSignedIn || !userId || guard.isBlocked) return;
    let cancelled = false;
    const cached = getCachedCloudBackups(userId);
    if (cached) {
      Promise.resolve(cached).then((items) => {
        if (!cancelled) setCloudBackups(items);
      });
      return () => {
        cancelled = true;
      };
    }

    listCloudBackups(userId)
      .then((list) => {
        setCachedCloudBackups(userId, list);
        if (!cancelled) setCloudBackups(list);
      })
      .catch((err) => {
        if (!isQuotaGuardError(err)) {
          console.warn("Failed to list cloud backups:", err);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [guard.isBlocked, isSignedIn, userId]);

  async function handleExportZip() {
    setExporting("zip");
    setExportStatus("");
    try {
      const payload = await exportFullAccountZip(data, { includeSecrets });
      setExportStatus(
        `Berhasil ekspor ZIP (${payload.counts.holdings} holdings, ${payload.counts.snapshots} snapshots, ${payload.counts.cashflowRecords} cashflow).`,
      );
    } catch (err) {
      setExportStatus(`Gagal ekspor ZIP: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setExporting(null);
    }
  }

  function handleExportJson() {
    setExporting("json");
    setExportStatus("");
    try {
      const payload = exportFullAccountJson(data, { includeSecrets });
      setExportStatus(
        `Berhasil ekspor JSON (${payload.counts.holdings} holdings, ${payload.counts.snapshots} snapshots).`,
      );
    } catch (err) {
      setExportStatus(`Gagal ekspor JSON: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setExporting(null);
    }
  }

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setImportStatus(null);
    try {
      const parsed = await parseAccountBackupFile(file);
      setParsedImport({ ...parsed, filename: file.name });
    } catch (err) {
      setParsedImport(null);
      setImportStatus({
        ok: false,
        message: err instanceof Error ? err.message : "File backup tidak valid.",
      });
    }
  }

  async function applyImport() {
    if (!parsedImport) return;
    setImporting(true);
    setImportStatus(null);
    try {
      if (isSignedIn && userId && !guard.isBlocked) {
        await createCloudBackup(
          userId,
          data,
          `Auto safety sebelum import (${parsedImport.filename})`,
          "pre_import",
        ).catch(() => null);
      }

      onChange((current) =>
        mergePortfolioBackup(
          current,
          parsedImport.backup.data,
          importMode,
          parsedImport.backup.includesSecrets,
        ),
      );

      setImportStatus({
        ok: true,
        message: guard.isBlocked
          ? `Import (${importMode === "replace" ? "Replace All" : "Smart Merge"}) diterapkan ke cache lokal (sinkronisasi Firebase ditahan oleh Quota Guard).`
          : `Import (${importMode === "replace" ? "Replace All" : "Smart Merge"}) berhasil diterapkan dan sedang disinkronkan ke Firestore.`,
      });
      setParsedImport(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (!guard.isBlocked) {
        invalidateCachedCloudBackups(userId ?? "");
        await refreshCloudBackups(true);
      }
    } catch (err) {
      setImportStatus({
        ok: false,
        message: err instanceof Error ? err.message : "Import gagal.",
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleCreateCloudBackup() {
    if (!isSignedIn || !userId) return;
    setCreatingBackup(true);
    try {
      await createCloudBackup(userId, data, backupLabel.trim() || "Manual Restore Point", "manual");
      setBackupLabel("");
      invalidateCachedCloudBackups(userId);
      await refreshCloudBackups(true);
    } catch (err) {
      setImportStatus({
        ok: false,
        message: err instanceof Error ? err.message : "Gagal membuat cloud backup.",
      });
    } finally {
      setCreatingBackup(false);
    }
  }

  async function handleRestoreCloudBackup(meta: CloudBackupMeta) {
    if (!isSignedIn || !userId) return;
    setRestoringId(meta.id);
    try {
      await createCloudBackup(userId, data, `Safety sebelum restore (${meta.label})`, "pre_restore").catch(() => null);
      const restored = await loadCloudBackup(userId, meta.id);
      if (!restored) throw new Error("Payload backup tidak ditemukan.");
      onChange((current) => mergePortfolioBackup(current, restored, "replace", false));
      setImportStatus({
        ok: true,
        message: `Restore point "${meta.label}" berhasil dipulihkan!`,
      });
      invalidateCachedCloudBackups(userId);
      await refreshCloudBackups(true);
    } catch (err) {
      setImportStatus({
        ok: false,
        message: err instanceof Error ? err.message : "Gagal memulihkan restore point.",
      });
    } finally {
      setRestoringId(null);
    }
  }

  async function handleDownloadCloudBackup(meta: CloudBackupMeta) {
    if (!isSignedIn || !userId) return;
    try {
      const restored = await loadCloudBackup(userId, meta.id);
      if (!restored) return;
      download(
        `aegis-restore-point-${meta.createdAt.slice(0, 10)}.aegis.json`,
        JSON.stringify(restored, null, 2),
        "application/json;charset=utf-8",
      );
    } catch (err) {
      setImportStatus({
        ok: false,
        message: err instanceof Error ? err.message : "Gagal mengunduh restore point.",
      });
    }
  }

  async function handleDeleteCloudBackup(backupId: string) {
    if (!isSignedIn || !userId) return;
    try {
      await deleteCloudBackup(userId, backupId);
      invalidateCachedCloudBackups(userId);
      await refreshCloudBackups(true);
    } catch (err) {
      setImportStatus({
        ok: false,
        message: err instanceof Error ? err.message : "Gagal menghapus restore point.",
      });
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Full Account Export */}
      <Card className="p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/10 text-amber-300">
              <Archive size={20} />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-300/80">
                1-Click Full Account Backup
              </p>
              <h3 className="mt-1 text-lg font-semibold text-white">Ekspor Seluruh Data Akun</h3>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-400">
                Mengekspor <strong>seluruh isi akun dalam 1 file</strong>: Master Data (Assets, Platforms, Labels, dll),
                Holdings, seluruh riwayat Snapshots, Auto Sync connections, Cashflow, Settings DSS, Simulator, dan Share
                Tokens.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: "Holdings", val: data.holdings.length },
            { label: "Snapshots", val: data.snapshots.length },
            { label: "Master Assets", val: (data.masters.assets ?? []).length },
            { label: "Cashflow", val: data.cashflow.records.length },
            { label: "Auto Sync", val: data.autoPortfolio.connections.length },
            { label: "DSS Targets", val: Object.keys(data.settings.dss.targetAllocations).length },
            { label: "Sim Presets", val: data.settings.simulator?.customPresets.length ?? 0 },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-center">
              <p className="text-base font-semibold text-amber-200 tabular-nums">{stat.val}</p>
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">{stat.label}</p>
            </div>
          ))}
        </div>

        <label className="mt-4 flex items-start gap-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeSecrets}
            onChange={(e) => setIncludeSecrets(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-amber-500"
          />
          <span>
            <span className="font-semibold text-amber-200">Sertakan API Keys & MCP Secret Key</span>
            <span className="mt-0.5 block text-zinc-400">
              Nonaktif secara default demi keamanan. Aktifkan hanya jika ingin memindahkan seluruh API key ke akun baru dan simpan file di tempat aman.
            </span>
          </span>
        </label>

        <div className="mt-5 flex flex-wrap gap-3">
          <button className="primary-button" onClick={handleExportZip} disabled={exporting !== null}>
            {exporting === "zip" ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            Ekspor Full ZIP (Recommended: JSON + CSVs)
          </button>
          <button className="secondary-button" onClick={handleExportJson} disabled={exporting !== null}>
            {exporting === "json" ? <Loader2 size={16} className="animate-spin" /> : <FileJson size={16} />}
            Ekspor .aegis.json
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
          <FileSpreadsheet size={13} className="text-amber-300" />
          <span>
            Paket ZIP berisi: <code>aegis-backup.json</code> (restore utuh) + <code>snapshots-detailed.csv</code> +{" "}
            <code>holdings.csv</code> + <code>cashflow.csv</code> + <code>masters-assets.csv</code>.
          </span>
        </div>

        {exportStatus ? (
          <div className="mt-4 flex items-center gap-2 rounded-md border border-emerald-400/25 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 size={14} /> {exportStatus}
          </div>
        ) : null}
      </Card>

      {/* 2. 1-Step Full Account Import */}
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/10 text-amber-300">
            <Upload size={20} />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-300/80">
              1-Step Full Restore
            </p>
            <h3 className="mt-1 text-lg font-semibold text-white">Impor Backup Akun (.zip / .json)</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Pilih file backup <code>.zip</code> atau <code>.aegis.json</code> untuk memulihkan atau menggabungkan seluruh data akun dalam 1 langkah.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json,.aegis.json"
            onChange={(e) => void handleFileSelect(e.target.files?.[0])}
            className="aegis-file-input"
          />
        </div>

        {parsedImport ? (
          <div className="mt-4 rounded-lg border border-amber-400/30 bg-amber-500/5 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-white">{parsedImport.filename}</p>
                <p className="text-xs text-zinc-400">
                  Diekspor pada {new Date(parsedImport.backup.exportedAt).toLocaleString("id-ID")} • Format:{" "}
                  {parsedImport.sourceType.toUpperCase()} • API Keys:{" "}
                  {parsedImport.backup.includesSecrets ? "Disertakan" : "Disanitasi (key Anda tetap dipertahankan)"}
                </p>
              </div>
              <span className="badge badge-green">Valid Backup</span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
              <div className="rounded border border-white/10 bg-black/20 px-3 py-2">
                <span className="text-zinc-500">Holdings:</span>{" "}
                <strong className="text-white">{parsedImport.backup.counts.holdings}</strong>
              </div>
              <div className="rounded border border-white/10 bg-black/20 px-3 py-2">
                <span className="text-zinc-500">Snapshots:</span>{" "}
                <strong className="text-white">{parsedImport.backup.counts.snapshots}</strong>
              </div>
              <div className="rounded border border-white/10 bg-black/20 px-3 py-2">
                <span className="text-zinc-500">Cashflow:</span>{" "}
                <strong className="text-white">{parsedImport.backup.counts.cashflowRecords}</strong>
              </div>
              <div className="rounded border border-white/10 bg-black/20 px-3 py-2">
                <span className="text-zinc-500">Master Assets:</span>{" "}
                <strong className="text-white">{parsedImport.backup.counts.masterAssets}</strong>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label
                className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs cursor-pointer ${importMode === "replace"
                    ? "border-amber-400/50 bg-amber-400/10 text-white"
                    : "border-white/10 bg-black/20 text-zinc-400"
                  }`}
              >
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === "replace"}
                  onChange={() => setImportMode("replace")}
                  className="mt-0.5 accent-amber-500"
                />
                <span>
                  <strong className="block text-sm">Replace All (Restore Utuh)</strong>
                  Mengganti seluruh data saat ini dengan isi backup. Restore point otomatis dibuat sebelum timpa.
                </span>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs cursor-pointer ${importMode === "merge"
                    ? "border-amber-400/50 bg-amber-400/10 text-white"
                    : "border-white/10 bg-black/20 text-zinc-400"
                  }`}
              >
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === "merge"}
                  onChange={() => setImportMode("merge")}
                  className="mt-0.5 accent-amber-500"
                />
                <span>
                  <strong className="block text-sm">Smart Merge (Gabungkan)</strong>
                  Menggabungkan data backup tanpa menghapus holdings/snapshots yang sudah ada saat ini.
                </span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button className="primary-button" onClick={applyImport} disabled={importing}>
                {importing ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
                Terapkan Import Sekarang
              </button>
              <button
                className="ghost-button"
                onClick={() => {
                  setParsedImport(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
              >
                Batal
              </button>
            </div>
          </div>
        ) : null}

        {importStatus?.message ? (
          <div
            className={`mt-4 flex items-start gap-2 rounded-md border px-3 py-2.5 text-xs ${importStatus.ok
                ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                : "border-rose-400/25 bg-rose-400/10 text-rose-100"
              }`}
          >
            {importStatus.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <ShieldAlert size={14} className="mt-0.5 shrink-0" />}
            <span>{importStatus.message}</span>
          </div>
        ) : null}
      </Card>

      {/* 3. Cloud Restore Points */}
      <Card className="p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/10 text-amber-300">
              <History size={20} />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-300/80">
                Cloud Safety Vault
              </p>
              <h3 className="mt-1 text-lg font-semibold text-white">Cloud Restore Points</h3>
              <p className="mt-1 text-xs text-zinc-400">
                Titik pemulihan otomatis sebelum perubahan massal AI (MCP) atau Import, plus backup manual ke Firestore.
              </p>
            </div>
          </div>
          {isSignedIn ? (
            <button
              className="secondary-button shrink-0"
              onClick={() => void refreshCloudBackups(true)}
              disabled={loadingBackups || guard.isBlocked}
            >
              {loadingBackups ? <Loader2 size={14} className="animate-spin" /> : <Cloud size={14} />}
              Refresh
            </button>
          ) : null}
        </div>

        {!isSignedIn ? (
          <p className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4 text-xs text-zinc-400">
            Login ke akun Google/Email Anda untuk mengaktifkan Cloud Restore Points di Firestore.
          </p>
        ) : (
          <>
            {guard.isBlocked ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-400/25 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-100">
                <span>
                  {guard.isCacheOnly
                    ? "Mode Cache Saja aktif (0 operasi Firebase). Cloud Restore Points dijeda — Ekspor & Impor ZIP/JSON lokal tetap berjalan normal."
                    : "Kuota gratis Firebase mencapai batas aman. Cloud Restore Points ditahan sementara; gunakan Ekspor ZIP/JSON lokal."}
                </span>
                <button
                  type="button"
                  onClick={() => openQuotaGuardModal({ source: "Backup & Restore" })}
                  className="rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
                >
                  Kelola Mode
                </button>
              </div>
            ) : null}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <input
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                placeholder="Nama restore point (contoh: Sebelum rapikan Master Data)"
                disabled={guard.isBlocked}
                className="flex-1 rounded-md border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400 disabled:opacity-50"
              />
              <button
                className="primary-button shrink-0"
                onClick={handleCreateCloudBackup}
                disabled={creatingBackup || guard.isBlocked}
              >
                {creatingBackup ? <Loader2 size={16} className="animate-spin" /> : <Cloud size={16} />}
                Buat Restore Point
              </button>
            </div>

            <div className="mt-4 divide-y divide-white/10 rounded-lg border border-white/10 bg-black/20">
              {cloudBackups.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  Belum ada Cloud Restore Point tersimpan.
                </div>
              ) : (
                cloudBackups.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm text-white">{item.label}</span>
                        <span className="badge badge-muted">{item.reason}</span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-500">
                        {item.createdAt ? new Date(item.createdAt).toLocaleString("id-ID") : "-"} •{" "}
                        {item.summary.holdings} holdings • {item.summary.snapshots} snapshots •{" "}
                        {item.summary.masterAssets} master assets
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        className="secondary-button text-xs"
                        onClick={() => handleRestoreCloudBackup(item)}
                        disabled={restoringId === item.id}
                      >
                        {restoringId === item.id ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <RotateCcw size={14} />
                        )}
                        Restore
                      </button>
                      <button
                        className="icon-button"
                        title="Download JSON"
                        onClick={() => handleDownloadCloudBackup(item)}
                      >
                        <Download size={14} />
                      </button>
                      <button
                        className="icon-button text-rose-300"
                        title="Hapus"
                        onClick={() => handleDeleteCloudBackup(item.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
