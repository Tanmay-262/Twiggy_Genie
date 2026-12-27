export interface McpToolCallResult<T = unknown> {
  ok: boolean;
  data?: T;
  errorText?: string;
}

export async function callMcpTool<T = unknown>(
  mcpUrl: string,
  bearerToken: string,
  toolName: string,
  args: Record<string, unknown>
): Promise<McpToolCallResult<T>> {
  const res = await fetch(mcpUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: {
        name: toolName,
        arguments: args,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    return { ok: false, errorText: `MCP HTTP ${res.status}: ${text}` };
  }

  const payload = await res.json();
  if (payload.error) {
    return {
      ok: false,
      errorText: payload.error.message || JSON.stringify(payload.error),
    };
  }

  const result = payload.result;
  if (result?.isError) {
    const errMsg =
      result.content?.[0]?.text || "MCP tool returned an error.";
    return { ok: false, errorText: errMsg };
  }

  if (result?.structuredContent !== undefined) {
    return { ok: true, data: result.structuredContent as T };
  }

  const text = result?.content?.[0]?.text;
  if (typeof text === "string") {
    try {
      return { ok: true, data: JSON.parse(text) as T };
    } catch {
      return { ok: true, data: text as unknown as T };
    }
  }

  return { ok: true, data: result as T };
}
