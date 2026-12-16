import { NextResponse } from "next/server";
import {
  savePublicShare,
  updatePublicShareStatus,
  type PublicSharePayload,
} from "@/lib/share-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authFromBearer(request: Request) {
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
    };
    const ownerId = claims.user_id || claims.sub || claims.email;
    return ownerId ? { token, ownerId } : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const auth = authFromBearer(request);
  if (!auth) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      action?: "publish" | "revoke" | "delete";
      token?: string;
      payload?: PublicSharePayload;
    };

    const action = body.action;
    const token = String(body.token || body.payload?.token || "").trim();
    if (!token) {
      return NextResponse.json({ error: "Share token is required." }, { status: 400 });
    }

    if (action === "publish") {
      if (!body.payload) {
        return NextResponse.json({ error: "Share payload is required." }, { status: 400 });
      }
      const sanitizedPayload: PublicSharePayload = {
        ...body.payload,
        token,
        ownerId: auth.ownerId,
        updatedAt: new Date().toISOString(),
      };
      const saved = await savePublicShare(sanitizedPayload, auth.token);
      return NextResponse.json({
        ok: true,
        token,
        storage: saved.storage,
        quotaGuardBlocked: saved.quotaGuardBlocked ?? false,
        guardMode: saved.guardMode,
      });
    }

    if (action === "revoke" || action === "delete") {
      const res = await updatePublicShareStatus(token, auth.ownerId, action, auth.token);
      return NextResponse.json({
        ok: true,
        token,
        action,
        quotaGuardBlocked: res.quotaGuardBlocked ?? false,
      });
    }

    return NextResponse.json({ error: "Unsupported share action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Share operation failed." },
      { status: 500 },
    );
  }
}
