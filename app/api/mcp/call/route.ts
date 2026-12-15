import { NextRequest, NextResponse } from "next/server";
import { executeAegisTool } from "@/lib/mcp/tools";
import { mcpCorsHeaders, resolveMcpUserAndAuth } from "@/lib/mcp/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders });
}

export async function POST(request: NextRequest) {
  const auth = await resolveMcpUserAndAuth(request);
  if (!auth.authenticated) {
    return NextResponse.json(
      { ok: false, error: auth.error || "Unauthorized" },
      { status: 401, headers: mcpCorsHeaders },
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text);
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400, headers: mcpCorsHeaders },
    );
  }

  const queryTool = request.nextUrl.searchParams.get("tool");
  const toolName = String(queryTool || body.tool || body.name || "").trim();
  if (!toolName) {
    return NextResponse.json(
      { ok: false, error: "Missing 'tool' name in query parameter or JSON body." },
      { status: 400, headers: mcpCorsHeaders },
    );
  }

  const toolArgs: Record<string, unknown> =
    body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments)
      ? (body.arguments as Record<string, unknown>)
      : queryTool
        ? body
        : {};

  const targetUserId = String(toolArgs.userId || auth.userId);
  const execution = await executeAegisTool(toolName, toolArgs, targetUserId);

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(execution.text);
  } catch {
    parsed = execution.text;
  }

  return NextResponse.json(
    {
      ok: !execution.isError,
      tool: toolName,
      result: execution.text,
      data: parsed,
    },
    {
      status: execution.isError ? 400 : 200,
      headers: mcpCorsHeaders,
    },
  );
}
