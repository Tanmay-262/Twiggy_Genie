"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GenieChat } from "./GenieChat";

interface CartItem {
  dishId: string;
  dishName: string;
  price: number;
  quantity: number;
  lineTotal: number;
}

interface CartState {
  restaurant: { id: string; name: string; city: string } | null;
  items: CartItem[];
  subtotal: number;
  effectiveDiet: string;
  effectiveAllergens: string[];
  budget: number | null;
  address: string;
}

interface TrackedOrder {
  orderId: string;
  restaurantName: string;
  total: number;
  etaMinutes: number;
  status: string;
  address: string;
}

export function GenieWorkspace({
  initialOrderId,
}: {
  initialOrderId?: string | null;
}) {
  const [cart, setCart] = useState<CartState | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(
    initialOrderId ?? null
  );
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrder | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const trackingStartRef = useRef<number>(Date.now());

  const refreshCart = useCallback(async () => {
    try {
      const res = await fetch("/api/cart");
      if (!res.ok) return;
      const data = await res.json();
      setCart(data.cart);
      if (data.latestOrder?.orderId && !activeOrderId) {
        setActiveOrderId(data.latestOrder.orderId);
      }
    } catch {
      // ignore transient fetch errors
    }
  }, [activeOrderId]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  useEffect(() => {
    if (!activeOrderId) return;
    trackingStartRef.current = Date.now();
    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let closed = false;

    const startPolling = () => {
      if (pollTimer || closed) return;
      pollTimer = setInterval(async () => {
        try {
          const res = await fetch(`/api/orders/${activeOrderId}`);
          if (!res.ok) return;
          const data = await res.json();
          if (data.order) {
            setTrackedOrder(data.order);
            if (
              data.order.status === "DELIVERED" ||
              data.order.status === "CANCELLED"
            ) {
              if (pollTimer) clearInterval(pollTimer);
            }
          }
        } catch {
          // ignore
        }
      }, 15_000);
    };

    const connectSse = () => {
      if (closed) return;
      // Fallback to polling if tracking exceeds 30 minutes
      if (Date.now() - trackingStartRef.current > 30 * 60 * 1000) {
        startPolling();
        return;
      }

      es = new EventSource(`/api/orders/${activeOrderId}/events`);
      es.addEventListener("status", (ev) => {
        const order = JSON.parse((ev as MessageEvent).data) as TrackedOrder;
        setTrackedOrder(order);
      });
      es.addEventListener("done", (ev) => {
        const order = JSON.parse((ev as MessageEvent).data) as TrackedOrder;
        setTrackedOrder(order);
        closed = true;
        es?.close();
      });
      es.addEventListener("reconnect", () => {
        es?.close();
        setTimeout(connectSse, 500);
      });
      es.onerror = () => {
        es?.close();
        if (!closed) {
          setTimeout(connectSse, 3000);
        }
      };
    };

    connectSse();

    return () => {
      closed = true;
      es?.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [activeOrderId]);

  async function handleCancelOrder() {
    if (!activeOrderId) return;
    setCancelError(null);
    const res = await fetch(`/api/orders/${activeOrderId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCancelError(data.error || "Cannot cancel order");
    } else {
      setTrackedOrder((prev) =>
        prev ? { ...prev, status: data.status } : prev
      );
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2">
        <GenieChat
          onToolActivity={refreshCart}
          onOrderPlaced={(id) => {
            setActiveOrderId(id);
            refreshCart();
          }}
        />
      </div>

      <aside className="space-y-4">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-sm">Live Cart</h2>
            <button
              type="button"
              onClick={refreshCart}
              className="text-xs text-zinc-400 hover:text-zinc-200"
            >
              Refresh
            </button>
          </div>

          {!cart || cart.items.length === 0 ? (
            <p className="text-xs text-zinc-500">Your cart is empty.</p>
          ) : (
            <div className="space-y-2">
              {cart.restaurant && (
                <div className="text-xs font-medium text-emerald-400">
                  {cart.restaurant.name} ({cart.restaurant.city})
                </div>
              )}
              <ul className="divide-y divide-zinc-800 text-xs">
                {cart.items.map((item) => (
                  <li key={item.dishId} className="py-1.5 flex justify-between">
                    <span>
                      {item.quantity}× {item.dishName}
                    </span>
                    <span className="font-mono">₹{item.lineTotal}</span>
                  </li>
                ))}
              </ul>
              <div className="pt-2 border-t border-zinc-800 flex justify-between text-sm font-semibold">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              {cart.subtotal > 2000 && (
                <div className="text-xs text-amber-400">
                  Above ₹2,000: requires second confirmation
                </div>
              )}
              {cart.budget && cart.subtotal > cart.budget && (
                <div className="text-xs text-amber-400">
                  Over budget (₹{cart.budget})
                </div>
              )}
            </div>
          )}

          {cart && (
            <div className="pt-2 border-t border-zinc-800 text-[11px] text-zinc-400 space-y-0.5">
              <div>Diet: {cart.effectiveDiet}</div>
              <div>
                Allergens:{" "}
                {cart.effectiveAllergens.length
                  ? cart.effectiveAllergens.join(", ")
                  : "none"}
              </div>
              <div>Deliver to: {cart.address}</div>
            </div>
          )}
        </div>

        {trackedOrder && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-sm">Live Order Status</h2>
              <span className="rounded bg-emerald-950 border border-emerald-800 px-2 py-0.5 text-[11px] font-mono text-emerald-300">
                {trackedOrder.status}
              </span>
            </div>
            <div className="text-xs text-zinc-300">
              {trackedOrder.restaurantName} · ₹{trackedOrder.total} · ETA{" "}
              {trackedOrder.etaMinutes} min
            </div>
            <div className="text-[11px] text-zinc-500 font-mono">
              #{trackedOrder.orderId.slice(0, 8)}
            </div>
            {cancelError && (
              <div className="text-xs text-red-400">{cancelError}</div>
            )}
            {(trackedOrder.status === "PLACED" ||
              trackedOrder.status === "ACCEPTED") && (
              <button
                type="button"
                onClick={handleCancelOrder}
                className="w-full rounded-lg bg-red-950 hover:bg-red-900 border border-red-800 py-1.5 text-xs text-red-200"
              >
                Cancel Order
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
