import { NextRequest, NextResponse } from "next/server";
import {
  getFirestoreQuotaWindow,
  type FirebaseQuotaApiResponse,
  type FirebaseQuotaHourlyPoint,
  type FirebaseQuotaTotals,
} from "@/lib/firebase-usage-tracker";
import {
  getServerQuotaGuardSnapshot,
  recordServerOfficialTotals,
} from "@/lib/firebase-quota-guard-server";
import { getAdminAccessToken } from "@/lib/mcp/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  key: string;
  expiresAt: number;
  payload: FirebaseQuotaApiResponse;
}

let quotaCache: CacheEntry | null = null;

const METRIC_TYPES = {
  reads: "firestore.googleapis.com/document/read_count",
  writes: "firestore.googleapis.com/document/write_count",
  deletes: "firestore.googleapis.com/document/delete_count",
} as const;

type MetricKey = keyof typeof METRIC_TYPES;

interface MonitoringPoint {
  interval?: {
    startTime?: string;
    endTime?: string;
  };
  value?: {
    int64Value?: string | number;
    doubleValue?: number;
  };
}

interface MonitoringTimeSeries {
  points?: MonitoringPoint[];
}

interface MonitoringResponse {
  timeSeries?: MonitoringTimeSeries[];
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

class MonitoringApiError extends Error {
  status: number;
  codeName?: string;

  constructor(status: number, message: string, codeName?: string) {
    super(message);
    this.status = status;
    this.codeName = codeName;
  }
}

async function fetchMetricSeries(
  projectId: string,
  accessToken: string,
  metricType: string,
  startIso: string,
  endIso: string,
): Promise<MonitoringTimeSeries[]> {
  const url = new URL(
    `https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(projectId)}/timeSeries`,
  );
  url.searchParams.set("filter", `metric.type = "${metricType}"`);
  url.searchParams.set("interval.startTime", startIso);
  url.searchParams.set("interval.endTime", endIso);
  url.searchParams.set("aggregation.alignmentPeriod", "3600s");
  url.searchParams.set("aggregation.perSeriesAligner", "ALIGN_SUM");
  url.searchParams.set("aggregation.crossSeriesReducer", "REDUCE_SUM");
  url.searchParams.set("view", "FULL");
  url.searchParams.set("pageSize", "1000");

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as MonitoringResponse;
  if (!res.ok) {
    throw new MonitoringApiError(
      res.status,
      json.error?.message || `Cloud Monitoring HTTP ${res.status}`,
      json.error?.status,
    );
  }

  return Array.isArray(json.timeSeries) ? json.timeSeries : [];
}

function extractPointValue(point: MonitoringPoint): number {
  const raw = point.value?.int64Value ?? point.value?.doubleValue ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
}

export async function GET(request: NextRequest) {
  const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";
  const window = getFirestoreQuotaWindow();
  const auth = await getAdminAccessToken();

  if (!auth.ok) {
    const guardSnapshot = getServerQuotaGuardSnapshot();
    const payload: FirebaseQuotaApiResponse = {
      status: auth.reason === "not_configured" ? "not_configured" : "error",
      projectId: auth.projectId,
      fetchedAt: window.nowIso,
      window,
      message: auth.message,
      serverTracked: guardSnapshot.serverTracked,
      guardState: guardSnapshot.guardState,
    };
    return NextResponse.json(payload);
  }

  const cacheKey = `${auth.projectId}:${window.ptDateKey}`;
  if (!forceRefresh && quotaCache && quotaCache.key === cacheKey && Date.now() < quotaCache.expiresAt) {
    const guardSnapshot = getServerQuotaGuardSnapshot();
    return NextResponse.json({
      ...quotaCache.payload,
      cached: true,
      serverTracked: guardSnapshot.serverTracked,
      guardState: guardSnapshot.guardState,
    });
  }

  const startMs = Date.parse(window.startIso);
  const nowMs = Date.parse(window.nowIso);
  const endIso = new Date(Math.max(nowMs, startMs + 60_000)).toISOString();

  try {
    const metricEntries = await Promise.all(
      (Object.keys(METRIC_TYPES) as MetricKey[]).map(async (key) => {
        const series = await fetchMetricSeries(
          auth.projectId,
          auth.accessToken,
          METRIC_TYPES[key],
          window.startIso,
          endIso,
        );
        return [key, series] as const;
      }),
    );

    const totals: FirebaseQuotaTotals = { reads: 0, writes: 0, deletes: 0 };
    const hourlyMap = new Map<string, FirebaseQuotaHourlyPoint>();

    for (const [metricKey, seriesList] of metricEntries) {
      for (const series of seriesList) {
        for (const point of series.points ?? []) {
          const val = extractPointValue(point);
          totals[metricKey] += val;

          const rawTime = point.interval?.startTime || point.interval?.endTime;
          if (!rawTime) continue;

          const parsedMs = Date.parse(rawTime);
          if (!Number.isFinite(parsedMs)) continue;
          const hourIso = new Date(parsedMs).toISOString();

          const existing = hourlyMap.get(hourIso) ?? {
            hourIso,
            reads: 0,
            writes: 0,
            deletes: 0,
          };
          existing[metricKey] += val;
          hourlyMap.set(hourIso, existing);
        }
      }
    }

    const hourly = Array.from(hourlyMap.values()).sort(
      (a, b) => Date.parse(a.hourIso) - Date.parse(b.hourIso),
    );

    recordServerOfficialTotals(window.ptDateKey, totals);
    const guardSnapshot = getServerQuotaGuardSnapshot();

    const payload: FirebaseQuotaApiResponse = {
      status: "ok",
      projectId: auth.projectId,
      credentialSource: auth.credentialSource,
      clientEmail: auth.clientEmail,
      fetchedAt: window.nowIso,
      cached: false,
      window,
      totals,
      hourly,
      serverTracked: guardSnapshot.serverTracked,
      guardState: guardSnapshot.guardState,
    };

    quotaCache = {
      key: cacheKey,
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    };

    return NextResponse.json(payload);
  } catch (error) {
    const guardSnapshot = getServerQuotaGuardSnapshot();
    if (error instanceof MonitoringApiError && error.status === 403) {
      const isApiDisabled = /has not been used|SERVICE_DISABLED|is disabled/i.test(error.message);
      const payload: FirebaseQuotaApiResponse = {
        status: isApiDisabled ? "api_disabled" : "permission_denied",
        projectId: auth.projectId,
        credentialSource: auth.credentialSource,
        clientEmail: auth.clientEmail,
        fetchedAt: window.nowIso,
        window,
        message: error.message,
        serverTracked: guardSnapshot.serverTracked,
        guardState: guardSnapshot.guardState,
      };
      return NextResponse.json(payload);
    }

    const payload: FirebaseQuotaApiResponse = {
      status: "error",
      projectId: auth.projectId,
      credentialSource: auth.credentialSource,
      clientEmail: auth.clientEmail,
      fetchedAt: window.nowIso,
      window,
      message: error instanceof Error ? error.message : "Gagal mengambil metrik Cloud Monitoring.",
      serverTracked: guardSnapshot.serverTracked,
      guardState: guardSnapshot.guardState,
    };
    return NextResponse.json(payload);
  }
}
