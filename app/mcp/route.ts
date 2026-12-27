import { NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateMcpBearer } from "@/lib/auth/session";
import { createTwiggyMcpServer } from "@/lib/mcp/server";

async function handleMcpRequest(req: Request): Promise<Response> {
  const userId = await authenticateMcpBearer(req.headers.get("authorization"));
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized: valid Bearer token required" },
      { status: 401 }
    );
  }

  const server = createTwiggyMcpServer(userId);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    await transport.close();
    await server.close();
  }
}

export async function POST(req: Request) {
  return handleMcpRequest(req);
}

export async function GET(req: Request) {
  return handleMcpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpRequest(req);
}
