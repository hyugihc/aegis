import { NextResponse } from "next/server";
import {
  getServerQuotaGuardSnapshot,
  updateServerQuotaGuardPolicy,
} from "@/lib/firebase-quota-guard-server";
import type { QuotaGuardDecision } from "@/lib/firebase-usage-tracker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifyBearerJwtPayload(request: Request): { ownerId: string } | null {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return null;
  const payload = token.split(".")[1];
  if (!payload) return null;

  try {
    const normalized = payload
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const claims = JSON.parse(Buffer.from(normalized, "base64").toString("utf8")) as {
      sub?: string;
      user_id?: string;
      email?: string;
      exp?: number;
    };
    if (typeof claims.exp === "number" && claims.exp * 1000 <= Date.now()) {
      return null;
    }
    const ownerId = claims.user_id || claims.sub || claims.email;
    return ownerId ? { ownerId } : null;
  } catch {
    return null;
  }
}

export async function GET() {
  const snapshot = getServerQuotaGuardSnapshot();
  return NextResponse.json({
    ok: true,
    ...snapshot,
  });
}

export async function POST(request: Request) {
  const auth = verifyBearerJwtPayload(request);
  if (!auth) {
    return NextResponse.json({ ok: false, error: "Authentication is required." }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      enabled?: unknown;
      safetyBufferPercent?: unknown;
      manualCacheOnly?: unknown;
      decision?: unknown;
    };

    const patch: {
      enabled?: boolean;
      safetyBufferPercent?: number;
      manualCacheOnly?: boolean;
      decision?: QuotaGuardDecision;
    } = {};

    if (typeof body.enabled === "boolean") {
      patch.enabled = body.enabled;
    }
    if (typeof body.safetyBufferPercent === "number" && Number.isFinite(body.safetyBufferPercent)) {
      patch.safetyBufferPercent = body.safetyBufferPercent;
    }
    if (typeof body.manualCacheOnly === "boolean") {
      patch.manualCacheOnly = body.manualCacheOnly;
    }
    if (body.decision === "none" || body.decision === "cache_only" || body.decision === "allow_billing") {
      patch.decision = body.decision;
    }

    const updated = updateServerQuotaGuardPolicy(patch);
    return NextResponse.json({
      ok: true,
      ...updated,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to update quota guard." },
      { status: 500 },
    );
  }
}
