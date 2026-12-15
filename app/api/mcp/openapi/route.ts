import { NextRequest, NextResponse } from "next/server";
import { AEGIS_MCP_TOOLS } from "@/lib/mcp/tools";
import { mcpCorsHeaders } from "@/lib/mcp/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders });
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = `${url.protocol}//${url.host}`;
  const userId = url.searchParams.get("userId") || "";
  const querySuffix = userId ? `?userId=${encodeURIComponent(userId)}` : "";

  const paths: Record<string, unknown> = {
    "/api/mcp/call": {
      post: {
        operationId: "executeAegisTool",
        summary: "Execute any Aegis portfolio tool by name and arguments",
        description:
          "Universal endpoint for ChatGPT Custom GPT Actions & Gemini Function Calling to invoke Aegis tools (summary, holdings, DSS, master data, asset price testing, backups).",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["tool"],
                properties: {
                  tool: {
                    type: "string",
                    enum: AEGIS_MCP_TOOLS.map((t) => t.name),
                    description: "The Aegis tool name to execute.",
                  },
                  arguments: {
                    type: "object",
                    additionalProperties: true,
                    description: "JSON arguments object matching the selected tool schema.",
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Tool execution result",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ok: { type: "boolean" },
                    tool: { type: "string" },
                    result: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
    },
  };

  // Expose individual per-tool paths so ChatGPT Actions & Gemini Extensions can call them directly with typed parameters
  for (const tool of AEGIS_MCP_TOOLS) {
    paths[`/api/mcp/call?tool=${tool.name}`] = {
      post: {
        operationId: tool.name,
        summary: tool.name,
        description: tool.description,
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: tool.inputSchema,
            },
          },
        },
        responses: {
          "200": {
            description: `Result from ${tool.name}`,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ok: { type: "boolean" },
                    tool: { type: "string" },
                    result: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
    };
  }

  const schema = {
    openapi: "3.1.0",
    info: {
      title: "Aegis Portfolio AI Connector API",
      version: "2.0.0",
      description:
        "OpenAPI 3.1 connector for ChatGPT Custom GPT Actions and Gemini Function Calling to read, audit, and manage your Aegis portfolio, Master Data, holdings, cashflow, and cloud backups.",
    },
    servers: [
      {
        url: `${origin}${querySuffix ? "" : ""}`,
        description: userId ? `Aegis Server (userId=${userId})` : "Aegis Server",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Aegis MCP Secret Key from Settings -> AI Connectors",
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths,
  };

  // If userId is passed, include it in server url variable or default query parameter on paths
  if (userId) {
    const withUserIdPaths: Record<string, unknown> = {};
    for (const [p, def] of Object.entries(paths)) {
      const separator = p.includes("?") ? "&" : "?";
      withUserIdPaths[`${p}${separator}userId=${encodeURIComponent(userId)}`] = def;
    }
    schema.paths = withUserIdPaths;
  }

  return NextResponse.json(schema, { headers: mcpCorsHeaders });
}
