export type IbkrFlexSyncedAsset = {
  assetType: string;
  symbol: string;
  name: string;
  quantity: number;
  currentPrice: number;
  value: number;
};

const FLEX_SEND_REQUEST_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/SendRequest";
const FLEX_DEFAULT_GET_STATEMENT_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement";

const RETRYABLE_FLEX_ERROR_CODES = new Set(["1003", "1004", "1005", "1006", "1007", "1008", "1009", "1018", "1019", "1021"]);

const ASSET_CATEGORY_MAP: Record<string, string> = {
  STK: "stock",
  ETF: "etf",
  OPT: "options",
  FUT: "futures",
  BOND: "bond",
  BILL: "bond",
  FUND: "fund",
  CASH: "cash",
  CRYPTO: "crypto",
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function unescapeXml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function extractTagText(xml: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = xml.match(regex);
  return match ? unescapeXml(match[1].trim()) : "";
}

export function parseXmlAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrString)) !== null) {
    const key = match[1];
    const rawValue = match[2] ?? match[3] ?? "";
    attrs[key] = unescapeXml(rawValue);
  }
  return attrs;
}

export function extractElements(xml: string, tagName: string): Array<Record<string, string>> {
  const elements: Array<Record<string, string>> = [];
  const regex = new RegExp(`<${tagName}\\b([^>]*?)(?:\\/>|>[\\s\\S]*?<\\/${tagName}>)`, "gi");
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    elements.push(parseXmlAttributes(match[1] ?? ""));
  }
  return elements;
}

function formatFlexErrorMessage(errorCode: string, errorMessage: string): string {
  const detail = errorMessage || "Permintaan IBKR Flex Query gagal.";
  const codeSuffix = errorCode ? ` (Kode ${errorCode})` : "";

  switch (errorCode) {
    case "1012":
      return `Flex Web Service Token kedaluwarsa${codeSuffix}: ${detail}. Buat token baru di IBKR Client Portal > Performance & Reports > Flex Queries > Configure Flex Web Service.`;
    case "1013":
      return `IP server tidak diizinkan oleh konfigurasi Flex Web Service${codeSuffix}: ${detail}. Periksa pembatasan IP pada pengaturan Flex Web Service di IBKR Client Portal.`;
    case "1014":
      return `Activity Flex Query ID tidak valid atau tidak ditemukan${codeSuffix}: ${detail}. Pastikan menggunakan 7 digit Query ID dari Activity Flex Query.`;
    case "1015":
      return `Flex Web Service Token tidak valid${codeSuffix}: ${detail}. Periksa kembali token Anda.`;
    case "1018":
      return `Terlalu banyak permintaan ke IBKR Flex Web Service${codeSuffix}: ${detail}. Tunggu beberapa saat sebelum mencoba sync ulang.`;
    default:
      return `IBKR Flex Web Service error${codeSuffix}: ${detail}`;
  }
}

export async function fetchIbkrFlexStatement(token: string, queryId: string): Promise<string> {
  const cleanToken = token.trim();
  const cleanQueryId = queryId.trim();

  if (!cleanToken) {
    throw new Error("Flex Web Service Token wajib diisi.");
  }
  if (!/^\d{5,12}$/.test(cleanQueryId)) {
    throw new Error("Activity Flex Query ID harus berupa angka (7 digit).");
  }

  const sendUrl = `${FLEX_SEND_REQUEST_URL}?t=${encodeURIComponent(cleanToken)}&q=${encodeURIComponent(cleanQueryId)}&v=3`;
  const sendResponse = await fetch(sendUrl, {
    cache: "no-store",
    headers: {
      "User-Agent": "AegisPortfolio/1.0",
      Accept: "application/xml, text/xml, */*",
    },
  });

  if (!sendResponse.ok) {
    throw new Error(`Gagal menghubungi IBKR Flex Web Service (HTTP ${sendResponse.status}).`);
  }

  const sendXml = await sendResponse.text();
  const status = extractTagText(sendXml, "Status");
  const referenceCode = extractTagText(sendXml, "ReferenceCode");
  const statementUrl = extractTagText(sendXml, "Url") || FLEX_DEFAULT_GET_STATEMENT_URL;
  const errorCode = extractTagText(sendXml, "ErrorCode");
  const errorMessage = extractTagText(sendXml, "ErrorMessage");

  if (status !== "Success" || !referenceCode) {
    throw new Error(formatFlexErrorMessage(errorCode, errorMessage));
  }

  const getUrl = `${statementUrl}?q=${encodeURIComponent(referenceCode)}&t=${encodeURIComponent(cleanToken)}&v=3`;

  await sleep(1500);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const stmtResponse = await fetch(getUrl, {
      cache: "no-store",
      headers: {
        "User-Agent": "AegisPortfolio/1.0",
        Accept: "application/xml, text/xml, */*",
      },
    });

    if (!stmtResponse.ok) {
      throw new Error(`Gagal mengambil laporan IBKR Flex (HTTP ${stmtResponse.status}).`);
    }

    const body = (await stmtResponse.text()).trim();
    if (!body.startsWith("<")) {
      throw new Error(
        "Format Activity Flex Query harus XML (bukan CSV). Ubah Format ke XML di pengaturan Activity Flex Query pada IBKR Client Portal.",
      );
    }

    if (/<FlexStatementResponse\b/i.test(body)) {
      const respStatus = extractTagText(body, "Status");
      const respCode = extractTagText(body, "ErrorCode");
      const respMsg = extractTagText(body, "ErrorMessage");

      if (respStatus === "Warn" || RETRYABLE_FLEX_ERROR_CODES.has(respCode)) {
        if (attempt < 7) {
          await sleep(2000);
          continue;
        }
        break;
      }

      throw new Error(formatFlexErrorMessage(respCode, respMsg));
    }

    if (/<FlexQueryResponse\b/i.test(body) || /<FlexStatements\b/i.test(body) || /<FlexStatement\b/i.test(body)) {
      return body;
    }

    throw new Error("Respons IBKR Flex Query tidak dikenali. Pastikan Flex Query menghasilkan laporan XML yang valid.");
  }

  throw new Error("IBKR Flex Query masih memproses laporan. Silakan coba sync lagi beberapa saat lagi.");
}

function addAggregatedAsset(
  map: Map<string, IbkrFlexSyncedAsset>,
  assetType: string,
  symbol: string,
  name: string,
  quantity: number,
  valueIdr: number,
) {
  const key = `${assetType}::${symbol}`;
  const existing = map.get(key);
  if (existing) {
    const nextQty = existing.quantity + quantity;
    const nextValue = existing.value + valueIdr;
    existing.quantity = nextQty;
    existing.value = nextValue;
    existing.currentPrice = nextQty !== 0 ? Math.abs(nextValue / nextQty) : 0;
    return;
  }

  map.set(key, {
    assetType,
    symbol,
    name,
    quantity,
    currentPrice: quantity !== 0 ? Math.abs(valueIdr / quantity) : 0,
    value: valueIdr,
  });
}

function mapAssetCategory(rawCategory: string | undefined): string {
  const upper = String(rawCategory ?? "").trim().toUpperCase();
  if (!upper) return "stock";
  return ASSET_CATEGORY_MAP[upper] ?? upper.toLowerCase();
}

export function parseIbkrFlexXml(
  xml: string,
  usdToIdrRate: number,
  fxToIdrMap?: Map<string, number>,
): IbkrFlexSyncedAsset[] {
  const statements: Array<{ attrs: Record<string, string>; body: string }> = [];
  const statementRegex = /<FlexStatement\b([^>]*)>([\s\S]*?)<\/FlexStatement>/gi;
  let match: RegExpExecArray | null;
  while ((match = statementRegex.exec(xml)) !== null) {
    statements.push({
      attrs: parseXmlAttributes(match[1] ?? ""),
      body: match[2] ?? "",
    });
  }

  if (statements.length === 0) {
    statements.push({ attrs: {}, body: xml });
  }

  const aggregated = new Map<string, IbkrFlexSyncedAsset>();

  for (const statement of statements) {
    const baseCurrency = String(statement.attrs.baseCurrency ?? "USD").trim().toUpperCase() || "USD";
    const baseToIdr =
      baseCurrency === "IDR"
        ? 1
        : baseCurrency === "USD"
          ? usdToIdrRate
          : (fxToIdrMap?.get(baseCurrency) ?? usdToIdrRate);

    // 1. Open Positions
    const rawPositions = extractElements(statement.body, "OpenPosition");
    const hasSummaryPositions = rawPositions.some((row) => row.levelOfDetail?.toUpperCase() === "SUMMARY");
    const positions = hasSummaryPositions
      ? rawPositions.filter((row) => row.levelOfDetail?.toUpperCase() === "SUMMARY")
      : rawPositions;

    for (const pos of positions) {
      const quantity = Number(pos.position ?? 0);
      if (!Number.isFinite(quantity) || quantity === 0) continue;

      const symbol = String(pos.symbol || pos.underlyingSymbol || pos.description || "UNKNOWN").trim().toUpperCase();
      const name = String(pos.description || symbol).trim();
      const assetType = mapAssetCategory(pos.assetCategory);
      const currency = String(pos.currency || baseCurrency).trim().toUpperCase();

      const rawPosValue = Number(pos.positionValue);
      const rawMarkPrice = Number(pos.markPrice);
      const nativeValue =
        Number.isFinite(rawPosValue) && pos.positionValue !== undefined && pos.positionValue !== ""
          ? rawPosValue
          : Number.isFinite(rawMarkPrice)
            ? quantity * rawMarkPrice
            : 0;

      const rawFxRateToBase = Number(pos.fxRateToBase);
      const fxRateToBase = Number.isFinite(rawFxRateToBase) && rawFxRateToBase > 0 ? rawFxRateToBase : 1;

      const valueIdr = currency === "IDR" ? nativeValue : nativeValue * fxRateToBase * baseToIdr;
      addAggregatedAsset(aggregated, assetType, symbol, name, quantity, valueIdr);
    }

    // 2. Cash Report
    const rawCashRows = extractElements(statement.body, "CashReportCurrency");
    const nonBaseSummaryRows = rawCashRows.filter((row) => row.currency?.toUpperCase() !== "BASE_SUMMARY");
    const cashRows = nonBaseSummaryRows.length > 0 ? nonBaseSummaryRows : rawCashRows;

    let extractedCashCount = 0;
    for (const row of cashRows) {
      const rawCurrency = String(row.currency ?? "").trim().toUpperCase();
      if (!rawCurrency) continue;
      const currency = rawCurrency === "BASE_SUMMARY" ? baseCurrency : rawCurrency;

      const endingCash = Number(row.endingCash ?? row.endingSettledCash ?? 0);
      if (!Number.isFinite(endingCash) || endingCash <= 0) continue;

      const rawFxRateToBase = Number(row.fxRateToBase);
      const fxToIdr =
        currency === "IDR"
          ? 1
          : Number.isFinite(rawFxRateToBase) && rawFxRateToBase > 0
            ? rawFxRateToBase * baseToIdr
            : baseToIdr;

      addAggregatedAsset(aggregated, "cash", currency, `${currency} Cash`, endingCash, endingCash * fxToIdr);
      extractedCashCount += 1;
    }

    // 3. Fallback to EquitySummaryByReportDateInBase when CashReport has no cash
    if (extractedCashCount === 0) {
      const equityRows = extractElements(statement.body, "EquitySummaryByReportDateInBase");
      if (equityRows.length > 0) {
        const latestRow = [...equityRows].sort((a, b) =>
          String(b.reportDate ?? "").localeCompare(String(a.reportDate ?? "")),
        )[0];
        const cashQty = Number(latestRow?.cash ?? 0);
        if (Number.isFinite(cashQty) && cashQty > 0) {
          addAggregatedAsset(aggregated, "cash", baseCurrency, `${baseCurrency} Cash`, cashQty, cashQty * baseToIdr);
        }
      }
    }
  }

  return Array.from(aggregated.values());
}

async function fetchBaseCurrenciesToIdr(currencies: string[]): Promise<Map<string, number>> {
  const fxToIdrMap = new Map<string, number>();
  const needed = currencies.filter((c) => c && c !== "USD" && c !== "IDR");
  if (needed.length === 0) return fxToIdrMap;

  await Promise.all(
    needed.map(async (currency) => {
      try {
        const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(currency)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const payload = (await res.json()) as { rates?: Record<string, number> };
        const idr = Number(payload.rates?.IDR ?? 0);
        if (Number.isFinite(idr) && idr > 0) {
          fxToIdrMap.set(currency, idr);
        }
      } catch {
        // Ignore and fall back to usdToIdrRate
      }
    }),
  );

  return fxToIdrMap;
}

export async function syncIbkrFlex(
  flexToken: string,
  flexQueryId: string,
  usdToIdrRate: number,
): Promise<IbkrFlexSyncedAsset[]> {
  const xml = await fetchIbkrFlexStatement(flexToken, flexQueryId);
  const statements = extractElements(xml, "FlexStatement");
  const baseCurrencies = Array.from(
    new Set(statements.map((s) => String(s.baseCurrency ?? "USD").trim().toUpperCase()).filter(Boolean)),
  );
  const fxToIdrMap = await fetchBaseCurrenciesToIdr(baseCurrencies);
  return parseIbkrFlexXml(xml, usdToIdrRate, fxToIdrMap);
}
