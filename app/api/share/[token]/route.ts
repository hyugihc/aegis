import { NextResponse } from "next/server";
import { getPublicShareByToken, sanitizeShareForViewer } from "@/lib/share-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const cleanToken = decodeURIComponent(token || "").trim();

  if (!cleanToken) {
    return NextResponse.json({ ok: false, status: "not_found", error: "Token tidak valid." }, { status: 404 });
  }

  const share = await getPublicShareByToken(cleanToken);
  if (!share) {
    return NextResponse.json(
      { ok: false, status: "not_found", error: "Share link tidak ditemukan atau belum dipublikasikan." },
      { status: 404 },
    );
  }

  if (!share.active) {
    return NextResponse.json(
      { ok: false, status: "revoked", error: "Share link ini sudah dicabut oleh pemiliknya." },
      { status: 410 },
    );
  }

  if (share.expiresAt && new Date(share.expiresAt).getTime() < Date.now()) {
    return NextResponse.json(
      { ok: false, status: "expired", error: "Share link ini sudah melewati masa berlaku." },
      { status: 410 },
    );
  }

  return NextResponse.json({
    ok: true,
    status: "active",
    share: sanitizeShareForViewer(share),
  });
}
