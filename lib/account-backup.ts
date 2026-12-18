import JSZip from "jszip";
import Papa from "papaparse";
import { appRelease } from "@/components/aegis/constants";
import { download } from "@/components/aegis/client-utils";
import {
  exportPortfolioCsv,
  getHoldingLabels,
  normalizeDssNewsSettings,
  normalizePortfolioData,
  type PortfolioData,
} from "@/lib/portfolio";

export type AegisFullBackupV1 = {
  format: "aegis-full-backup";
  schemaVersion: 1;
  exportedAt: string;
  appVersion: string;
  includesSecrets: boolean;
  counts: {
    holdings: number;
    snapshots: number;
    cashflowRecords: number;
    autoConnections: number;
    autoAssets: number;
    masterAssets: number;
    shareTokens: number;
  };
  data: PortfolioData;
};

export function buildFullBackupPayload(
  rawData: PortfolioData,
  options: { includeSecrets: boolean },
): AegisFullBackupV1 {
  const normalized = normalizePortfolioData(rawData);
  const data: PortfolioData = options.includeSecrets
    ? normalized
    : {
        ...normalized,
        settings: {
          ...normalized.settings,
          priceServices: {
            ...normalized.settings.priceServices,
            alphaVantageApiKey: "",
            finnhubApiKey: "",
            metalsDevApiKey: "",
            coinGeckoApiKey: "",
            coinMarketCapApiKey: "",
            twelveDataApiKey: "",
          },
          ai: {
            ...normalized.settings.ai,
            apiKey: "",
            apiKeys: { gemini: "", claude: "", openai: "" },
          },
          mcp: {
            enabled: normalized.settings.mcp?.enabled ?? true,
            apiKey: "",
          },
        },
      };

  return {
    format: "aegis-full-backup",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    appVersion: appRelease.version,
    includesSecrets: options.includeSecrets,
    counts: {
      holdings: data.holdings.length,
      snapshots: data.snapshots.length,
      cashflowRecords: data.cashflow.records.length,
      autoConnections: data.autoPortfolio.connections.length,
      autoAssets: data.autoPortfolio.assets.length,
      masterAssets: (data.masters.assets ?? []).length,
      shareTokens: data.shareTokens.length,
    },
    data,
  };
}

function buildHoldingsCsv(data: PortfolioData): string {
  const labels = getHoldingLabels(data.settings);
  const fields = [
    "id",
    "active",
    "asset",
    "assetSymbol",
    "assetType",
    "platform",
    "label",
    "accountCategory",
    "investmentType",
    "assetMedium",
    "riskFactor",
    "liquidity",
    "source",
    "notes",
    ...labels.map((l) => `custom_${l.id}`),
  ];

  const rows = data.holdings.map((h) => [
    h.id,
    h.active ? "1" : "0",
    h.asset,
    h.assetSymbol,
    h.assetType,
    h.platform,
    h.label,
    h.accountCategory,
    h.investmentType,
    h.assetMedium,
    h.riskFactor,
    h.liquidity,
    h.source,
    h.notes,
    ...labels.map((l) => String((h as Record<string, unknown>)[l.id] ?? "")),
  ]);

  return `\uFEFF${Papa.unparse({ fields, data: rows }, { delimiter: ";" })}`;
}

function buildCashflowCsv(data: PortfolioData): string {
  const fields = ["year", "month", "type", "name", "amount", "notes"];
  const rows: Array<Array<string | number>> = [];

  data.cashflow.records.forEach((rec) => {
    rec.incomes.forEach((inc) => {
      rows.push([rec.year, rec.month, "income", inc.name, inc.amount, rec.notes || ""]);
    });
    rec.allocations.forEach((alloc) => {
      rows.push([rec.year, rec.month, "allocation", alloc.name, alloc.amount, rec.notes || ""]);
    });
  });

  return `\uFEFF${Papa.unparse({ fields, data: rows }, { delimiter: ";" })}`;
}

function buildMasterAssetsCsv(data: PortfolioData): string {
  const fields = ["id", "name", "symbol", "type", "priceSource", "priceTicker", "priceUnit"];
  const rows = (data.masters.assets ?? []).map((item) => [
    item.id,
    item.name,
    item.symbol ?? "",
    item.type ?? "",
    item.priceSource ?? "auto",
    item.priceTicker ?? "",
    item.priceUnit ?? "toz",
  ]);
  return `\uFEFF${Papa.unparse({ fields, data: rows }, { delimiter: ";" })}`;
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

export function exportFullAccountJson(
  data: PortfolioData,
  options: { includeSecrets: boolean },
): AegisFullBackupV1 {
  const payload = buildFullBackupPayload(data, options);
  download(
    `aegis-full-backup-${dateStamp()}.aegis.json`,
    JSON.stringify(payload, null, 2),
    "application/json;charset=utf-8",
  );
  return payload;
}

export async function exportFullAccountZip(
  data: PortfolioData,
  options: { includeSecrets: boolean },
): Promise<AegisFullBackupV1> {
  const payload = buildFullBackupPayload(data, options);
  const zip = new JSZip();

  zip.file("aegis-backup.json", JSON.stringify(payload, null, 2));
  zip.file("snapshots-detailed.csv", exportPortfolioCsv(payload.data, undefined, "detailed"));
  zip.file("holdings.csv", buildHoldingsCsv(payload.data));
  zip.file("cashflow.csv", buildCashflowCsv(payload.data));
  zip.file("masters-assets.csv", buildMasterAssetsCsv(payload.data));
  zip.file(
    "README.txt",
    [
      "AEGIS PORTFOLIO FULL ACCOUNT BACKUP",
      `Exported at: ${payload.exportedAt}`,
      `App version: ${payload.appVersion}`,
      `Includes API secrets: ${payload.includesSecrets ? "YES (Keep this file private!)" : "NO (Sanitized)"}`,
      "",
      "Summary:",
      `- Holdings: ${payload.counts.holdings}`,
      `- Snapshots: ${payload.counts.snapshots}`,
      `- Cashflow records: ${payload.counts.cashflowRecords}`,
      `- Auto Sync connections: ${payload.counts.autoConnections}`,
      `- Auto Sync cached assets: ${payload.counts.autoAssets}`,
      `- Master assets: ${payload.counts.masterAssets}`,
      `- Share tokens: ${payload.counts.shareTokens}`,
      "",
      "How to restore:",
      "Upload this .zip file (or the inner aegis-backup.json) in Aegis Settings -> Backup & Restore.",
    ].join("\n"),
  );

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `aegis-full-backup-${dateStamp()}.zip`;
  link.click();
  URL.revokeObjectURL(url);

  return payload;
}

export async function parseAccountBackupFile(
  file: File,
): Promise<{ backup: AegisFullBackupV1; sourceType: "zip" | "json" }> {
  const lower = file.name.toLowerCase();
  let rawJsonText = "";
  let sourceType: "zip" | "json" = "json";

  if (lower.endsWith(".zip")) {
    sourceType = "zip";
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const jsonEntry =
      zip.file("aegis-backup.json") ??
      Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith(".json"));
    if (!jsonEntry) {
      throw new Error("File ZIP tidak berisi 'aegis-backup.json' yang valid.");
    }
    rawJsonText = await jsonEntry.async("string");
  } else {
    rawJsonText = await file.text();
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawJsonText) as Record<string, unknown>;
  } catch {
    throw new Error("Format JSON pada file backup tidak valid.");
  }

  if (parsed?.format === "aegis-full-backup" && parsed?.data) {
    const typedParsed = parsed as unknown as AegisFullBackupV1;
    const normalizedData = normalizePortfolioData(typedParsed.data);
    return {
      sourceType,
      backup: {
        ...typedParsed,
        data: normalizedData,
        counts: typedParsed.counts ?? {
          holdings: normalizedData.holdings.length,
          snapshots: normalizedData.snapshots.length,
          cashflowRecords: normalizedData.cashflow.records.length,
          autoConnections: normalizedData.autoPortfolio.connections.length,
          autoAssets: normalizedData.autoPortfolio.assets.length,
          masterAssets: (normalizedData.masters.assets ?? []).length,
          shareTokens: normalizedData.shareTokens.length,
        },
      },
    };
  }

  // Fallback: raw PortfolioData JSON
  if (parsed && Array.isArray(parsed.holdings) && Array.isArray(parsed.snapshots)) {
    const normalizedData = normalizePortfolioData(parsed as PortfolioData);
    return {
      sourceType,
      backup: buildFullBackupPayload(normalizedData, { includeSecrets: true }),
    };
  }

  throw new Error("File tidak dikenali sebagai Aegis Full Account Backup.");
}

function mergeByKey<T>(current: T[], incoming: T[], getKey: (item: T) => string): T[] {
  const map = new Map<string, T>();
  current.forEach((item) => map.set(getKey(item), item));
  incoming.forEach((item) => map.set(getKey(item), item));
  return Array.from(map.values());
}

export function mergePortfolioBackup(
  current: PortfolioData,
  incomingRaw: PortfolioData,
  mode: "replace" | "merge",
  incomingIncludesSecrets = false,
): PortfolioData {
  const incoming = normalizePortfolioData(incomingRaw);

  const mergedPriceServices = incomingIncludesSecrets
    ? incoming.settings.priceServices
    : {
        ...incoming.settings.priceServices,
        alphaVantageApiKey:
          incoming.settings.priceServices.alphaVantageApiKey || current.settings.priceServices.alphaVantageApiKey,
        finnhubApiKey: incoming.settings.priceServices.finnhubApiKey || current.settings.priceServices.finnhubApiKey,
        metalsDevApiKey: incoming.settings.priceServices.metalsDevApiKey || current.settings.priceServices.metalsDevApiKey,
        coinGeckoApiKey: incoming.settings.priceServices.coinGeckoApiKey || current.settings.priceServices.coinGeckoApiKey,
        coinMarketCapApiKey:
          incoming.settings.priceServices.coinMarketCapApiKey || current.settings.priceServices.coinMarketCapApiKey,
        twelveDataApiKey:
          incoming.settings.priceServices.twelveDataApiKey || current.settings.priceServices.twelveDataApiKey,
      };

  const mergedAi = incomingIncludesSecrets
    ? incoming.settings.ai
    : {
        ...incoming.settings.ai,
        apiKey: incoming.settings.ai.apiKey || current.settings.ai.apiKey,
        apiKeys: {
          gemini: incoming.settings.ai.apiKeys?.gemini || current.settings.ai.apiKeys?.gemini || "",
          claude: incoming.settings.ai.apiKeys?.claude || current.settings.ai.apiKeys?.claude || "",
          openai: incoming.settings.ai.apiKeys?.openai || current.settings.ai.apiKeys?.openai || "",
        },
      };

  const mergedMcp = incomingIncludesSecrets
    ? incoming.settings.mcp
    : {
        enabled: incoming.settings.mcp?.enabled ?? current.settings.mcp?.enabled ?? true,
        apiKey: incoming.settings.mcp?.apiKey || current.settings.mcp?.apiKey || "",
      };

  if (mode === "replace") {
    return normalizePortfolioData({
      ...incoming,
      profile: {
        ...incoming.profile,
        email: current.profile.email || incoming.profile.email,
      },
      settings: {
        ...incoming.settings,
        priceServices: mergedPriceServices,
        ai: mergedAi,
        mcp: mergedMcp,
      },
    });
  }

  // Smart Merge
  const masterKeys = Array.from(new Set([...Object.keys(current.masters), ...Object.keys(incoming.masters)]));
  const mergedMasters: PortfolioData["masters"] = {};
  masterKeys.forEach((key) => {
    mergedMasters[key] = mergeByKey(
      current.masters[key] ?? [],
      incoming.masters[key] ?? [],
      (item) => item.name.trim().toLowerCase() || item.id,
    );
  });

  const mergedLabels = mergeByKey(
    current.settings.holdingLabels ?? [],
    incoming.settings.holdingLabels ?? [],
    (l) => l.id,
  );

  return normalizePortfolioData({
    ...current,
    profile: {
      ...current.profile,
      displayName: incoming.profile.displayName || current.profile.displayName,
    },
    settings: {
      ...current.settings,
      ...incoming.settings,
      priceServices: mergedPriceServices,
      ai: mergedAi,
      mcp: mergedMcp,
      holdingLabels: mergedLabels,
      dss: {
        ...current.settings.dss,
        ...incoming.settings.dss,
        targetAllocations: {
          ...current.settings.dss.targetAllocations,
          ...incoming.settings.dss.targetAllocations,
        },
        rebalanceThresholds: {
          ...current.settings.dss.rebalanceThresholds,
          ...incoming.settings.dss.rebalanceThresholds,
        },
        news: normalizeDssNewsSettings(incoming.settings.dss.news ?? current.settings.dss.news),
      },
    },
    masters: mergedMasters,
    holdings: mergeByKey(current.holdings, incoming.holdings, (h) => h.id),
    snapshots: mergeByKey(current.snapshots, incoming.snapshots, (s) => s.date).sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
    autoPortfolio: {
      connections: mergeByKey(
        current.autoPortfolio.connections,
        incoming.autoPortfolio.connections,
        (c) => c.id,
      ),
      assets: mergeByKey(current.autoPortfolio.assets, incoming.autoPortfolio.assets, (a) => a.id),
    },
    cashflow: {
      incomeSources: mergeByKey(
        current.cashflow.incomeSources,
        incoming.cashflow.incomeSources,
        (s) => s.id,
      ),
      expenseCategories: mergeByKey(
        current.cashflow.expenseCategories,
        incoming.cashflow.expenseCategories,
        (c) => c.id,
      ),
      records: mergeByKey(current.cashflow.records, incoming.cashflow.records, (r) => `${r.year}-${r.month}`),
    },
    shareTokens: mergeByKey(current.shareTokens, incoming.shareTokens, (t) => t.token),
  });
}
