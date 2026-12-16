import { NextRequest, NextResponse } from "next/server";
import { AEGIS_MCP_TOOLS, executeAegisTool } from "@/lib/mcp/tools";
import { getAdminFirestore } from "@/lib/mcp/firebase-admin";
import { getSnapshotHealthForUser } from "@/lib/mcp/portfolio-service";
import { mcpCorsHeaders, resolveMcpUserAndAuth } from "@/lib/mcp/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders });
}

export async function DELETE() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders });
}

// GET: Supports legacy SSE (?transport=sse), Streamable HTTP 405 probe, & browser healthcheck
export async function GET(request: NextRequest) {
  const acceptHeader = request.headers.get("accept") || "";
  const explicitSse = request.nextUrl.searchParams.get("transport") === "sse";

  if (explicitSse) {
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const url = new URL(request.url);
    const postEndpoint = `${url.pathname}?sessionId=${sessionId}${url.search ? `&${url.search.slice(1)}` : ""}`;

    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(encoder.encode(`event: endpoint\ndata: ${postEndpoint}\n\n`));
      },
    });

    return new Response(stream, {
      headers: {
        ...mcpCorsHeaders,
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  // Per MCP Streamable HTTP spec (2025-03-26+): stateless servers without standalone SSE stream return 405
  if (acceptHeader.includes("text/event-stream") && !acceptHeader.includes("text/html")) {
    return new NextResponse(null, {
      status: 405,
      headers: {
        ...mcpCorsHeaders,
        Allow: "POST, DELETE, OPTIONS",
      },
    });
  }

  const auth = await resolveMcpUserAndAuth(request);
  const hasFirebaseAdmin = Boolean(getAdminFirestore());

  let snapshotDebug: { latestSnapshotDate?: string; snapshotsCount?: number } = {};
  if (auth.authenticated && auth.userId) {
    try {
      snapshotDebug = await getSnapshotHealthForUser(auth.userId);
    } catch {
      // Ignore if error during debug query
    }
  }

  const origin = request.url.split("/api/mcp")[0];

  return NextResponse.json(
    {
      name: "Aegis Investment Portfolio MCP & OpenAPI Connector",
      version: "2.0.0",
      protocol: "Model Context Protocol (JSON-RPC 2.0) + OpenAPI 3.1 Actions",
      status: "online",
      authStatus: {
        authenticated: auth.authenticated,
        authError: auth.authenticated ? null : auth.error,
        activeUserId: auth.authenticated ? auth.userId : null,
        firebaseAdminConfigured: hasFirebaseAdmin,
        ...snapshotDebug,
      },
      availableTools: AEGIS_MCP_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
      })),
      endpoints: {
        mcpStreamableHttp: `${origin}/api/mcp`,
        mcpSse: `${origin}/api/mcp?transport=sse`,
        openApiSchema: `${origin}/api/mcp/openapi`,
        restToolCall: `${origin}/api/mcp/call`,
      },
    },
    { headers: mcpCorsHeaders },
  );
}

// POST: Main MCP JSON-RPC 2.0 handler (Streamable HTTP for Claude, Gemini, ChatGPT)
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: Invalid JSON." },
      },
      { status: 400, headers: mcpCorsHeaders },
    );
  }

  const sessionHeader =
    request.headers.get("mcp-session-id") || `aegis_mcp_${Date.now().toString(36)}`;
  const responseHeaders = {
    ...mcpCorsHeaders,
    "Mcp-Session-Id": sessionHeader,
  };

  let authPromise: ReturnType<typeof resolveMcpUserAndAuth> | null = null;
  const getAuth = () => {
    if (!authPromise) {
      authPromise = resolveMcpUserAndAuth(request);
    }
    return authPromise;
  };

  if (Array.isArray(body)) {
    const responses = (
      await Promise.all(
        body.map((req) => handleSingleRpcRequest((req ?? {}) as Record<string, unknown>, getAuth)),
      )
    ).filter(Boolean);
    return NextResponse.json(responses, { headers: responseHeaders });
  }

  const response = await handleSingleRpcRequest((body ?? {}) as Record<string, unknown>, getAuth);
  if (!response) {
    return new NextResponse(null, { status: 202, headers: responseHeaders });
  }

  return NextResponse.json(response, { headers: responseHeaders });
}

async function handleSingleRpcRequest(
  rpc: Record<string, unknown>,
  getAuth: () => ReturnType<typeof resolveMcpUserAndAuth>,
) {
  const id = rpc?.id as string | number | null | undefined;
  const method = typeof rpc?.method === "string" ? rpc.method : undefined;
  const params = (rpc?.params && typeof rpc.params === "object" ? rpc.params : {}) as Record<string, unknown>;

  if (method === "notifications/initialized" || method?.startsWith("notifications/")) {
    return null;
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "initialize") {
    const requestedVersion = String(params?.protocolVersion ?? "");
    const negotiatedVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
      ? requestedVersion
      : "2025-03-26";

    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: negotiatedVersion,
        capabilities: {
          tools: {
            listChanged: false,
          },
        },
        serverInfo: {
          name: "aegis-mcp-server",
          version: "2.0.0",
        },
        instructions:
          "You are connected to the user's Aegis Investment Portfolio. You can read summaries, holdings (including all variables like investmentType, riskFactor, label, liquidity, accountCategory), DSS rebalance, cashflow, snapshots, and Master Data. Always call aegis_create_backup before performing bulk edits on Master Data or Holdings, and use aegis_test_asset_price to verify price API mappings like fiat_fx/USD or yahoo_finance/VWRA.L.",
      },
    };
  }

  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: AEGIS_MCP_TOOLS,
      },
    };
  }

  if (method === "tools/call") {
    const auth = await getAuth();
    if (!auth.authenticated) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: `Authentication failed: ${auth.error || "Unauthorized"}`,
            },
          ],
          isError: true,
        },
      };
    }

    const toolName = String(params?.name ?? "");
    const toolArgs = (params?.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Record<string, unknown>;
    const targetUserId = String(toolArgs.userId || auth.userId);

    const execution = await executeAegisTool(toolName, toolArgs, targetUserId);

    return {
      jsonrpc: "2.0",
      id,
      result: {
        content: [
          {
            type: "text",
            text: execution.text,
          },
        ],
        isError: execution.isError ?? false,
      },
    };
  }

  return {
    jsonrpc: "2.0",
    id,
    error: {
      code: -32601,
      message: `Method '${method}' not found.`,
    },
  };
}
