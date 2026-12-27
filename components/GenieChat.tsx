"use client";

import { useChat } from "ai/react";
import { useState } from "react";

interface GenieChatProps {
  onToolActivity?: () => void;
  onOrderPlaced?: (orderId: string) => void;
}

export function GenieChat({ onToolActivity, onOrderPlaced }: GenieChatProps) {
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});

  const { messages, input, handleInputChange, handleSubmit, isLoading, error } =
    useChat({
      api: "/api/chat",
      onFinish: (message) => {
        onToolActivity?.();
        const annotations = (message.annotations ?? []) as Array<{
          orderPlaced?: { orderId?: string } | null;
        }>;
        for (const a of annotations) {
          if (a?.orderPlaced?.orderId) {
            onOrderPlaced?.(a.orderPlaced.orderId);
          }
        }
      },
    });

  function toggleTool(id: string) {
    setExpandedTools((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
        <span className="font-semibold text-sm">Genie Chat (via /mcp)</span>
        {isLoading && (
          <span className="text-xs text-emerald-400 animate-pulse">
            Thinking...
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <p className="text-sm text-zinc-400">
            Ask Genie to find food, e.g. &ldquo;something spicy under ₹300 in 30 minutes, no peanuts&rdquo;.
          </p>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col gap-2 ${
              m.role === "user" ? "items-end" : "items-start"
            }`}
          >
            {m.toolInvocations && m.toolInvocations.length > 0 && (
              <div className="w-full max-w-xl space-y-1.5">
                {m.toolInvocations.map((ti) => {
                  const open = Boolean(expandedTools[ti.toolCallId]);
                  return (
                    <div
                      key={ti.toolCallId}
                      className="rounded-lg border border-zinc-800 bg-zinc-950 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTool(ti.toolCallId)}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-zinc-900"
                      >
                        <span className="font-mono text-emerald-400">
                          ⚙ {ti.toolName}
                        </span>
                        <span className="text-zinc-500">
                          {ti.state === "result" ? "done" : "running"} {open ? "▲" : "▼"}
                        </span>
                      </button>
                      {open && (
                        <div className="px-3 pb-2 space-y-1.5 border-t border-zinc-800 pt-2">
                          <div>
                            <div className="text-zinc-500">Input:</div>
                            <pre className="overflow-x-auto text-zinc-300">
                              {JSON.stringify(ti.args, null, 2)}
                            </pre>
                          </div>
                          {ti.state === "result" && (
                            <div>
                              <div className="text-zinc-500">Result:</div>
                              <pre className="overflow-x-auto max-h-48 text-zinc-300">
                                {JSON.stringify(ti.result, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {m.content && (
              <div
                className={`max-w-xl rounded-xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                  m.role === "user"
                    ? "bg-emerald-600 text-white"
                    : "bg-zinc-800 text-zinc-100"
                }`}
              >
                {m.content}
              </div>
            )}
          </div>
        ))}

        {error && (
          <div className="rounded border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">
            {error.message}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-zinc-800 flex gap-2 bg-zinc-950"
      >
        <input
          value={input}
          onChange={handleInputChange}
          placeholder="Order food or reply yes to confirm..."
          className="flex-1 rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-sm font-medium"
        >
          Send
        </button>
      </form>
    </div>
  );
}
