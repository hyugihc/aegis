import { NextResponse } from "next/server";
import {
  loadServerSecureCredentials,
  saveServerSecureCredentials,
  userIdFromBearerToken,
  type SecureCredentialType,
} from "@/lib/server-secure-credentials";

export const runtime = "nodejs";

type SaveBody = {
  action: "save";
  type: SecureCredentialType;
  connectionId: string;
  credentials: Record<string, string>;
};

type GetBody = {
  action: "get";
  type: SecureCredentialType;
  connectionId: string;
};

export async function POST(request: Request) {
  const auth = userIdFromBearerToken(request);
  if (!auth) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as SaveBody | GetBody;
    if (!body.type || !body.connectionId) {
      return NextResponse.json({ error: "Invalid secure credential request." }, { status: 400 });
    }

    if (body.action === "save") {
      const result = await saveServerSecureCredentials({
        type: body.type,
        connectionId: body.connectionId,
        credentials: body.credentials,
        token: auth.token,
        userId: auth.userId,
      });

      if (!result.ok) {
        return NextResponse.json(
          {
            ok: false,
            ...(result.quotaGuardBlocked ? { quotaGuardBlocked: true, mode: result.mode } : {}),
            ...(result.quotaExceeded ? { quotaExceeded: true } : {}),
            error: result.error,
          },
          { status: result.status },
        );
      }

      return NextResponse.json({ ok: true });
    }

    if (body.action === "get") {
      const result = await loadServerSecureCredentials({
        type: body.type,
        connectionId: body.connectionId,
        token: auth.token,
        userId: auth.userId,
        fallbackUid: auth.fallbackUid,
      });

      if (!result.ok) {
        return NextResponse.json(
          {
            credentials: null,
            ...(result.quotaGuardBlocked ? { quotaGuardBlocked: true, mode: result.mode } : {}),
            ...(result.quotaExceeded ? { quotaExceeded: true } : {}),
            error: result.error,
          },
          { status: result.status },
        );
      }

      return NextResponse.json({ credentials: result.credentials });
    }

    return NextResponse.json({ error: "Unsupported secure credential action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Secure credential request failed.";
    console.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
