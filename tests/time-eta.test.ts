import { describe, expect, it } from "vitest";
import { computeEtaMinutes, computeOrderStatus, computeTravelMinutes, isRestaurantOpenNow } from "@/lib/commerce";

describe("IST opening hours, ETA, and serverless order status", () => {
  it("evaluates 10:00-23:00 and 18:00-02:00 in Asia/Kolkata", () => {
    // 14:00 IST = 08:30 UTC
    const afternoonIst = new Date("2026-12-27T08:30:00Z");
    expect(isRestaurantOpenNow(true, "10:00-23:00", afternoonIst)).toBe(true);
    expect(isRestaurantOpenNow(true, "18:00-02:00", afternoonIst)).toBe(false);
    expect(isRestaurantOpenNow(false, "10:00-23:00", afternoonIst)).toBe(false);

    // 01:00 IST = 19:30 UTC previous day
    const lateNightIst = new Date("2026-12-26T19:30:00Z");
    expect(isRestaurantOpenNow(true, "10:00-23:00", lateNightIst)).toBe(false);
    expect(isRestaurantOpenNow(true, "18:00-02:00", lateNightIst)).toBe(true);
  });

  it("computes travel + prep ETA", () => {
    const travel = computeTravelMinutes("Bengaluru", 12.9716, 77.5946);
    expect(travel).toBe(5);
    expect(computeEtaMinutes(15, travel)).toBe(20);
  });

  it("computes order lifecycle from fixed timestamp timeline", () => {
    const placedAt = new Date("2026-12-27T10:00:00Z");
    expect(computeOrderStatus(placedAt, null, 35, new Date("2026-12-27T10:00:30Z"))).toBe("PLACED");
    expect(computeOrderStatus(placedAt, null, 35, new Date("2026-12-27T10:02:00Z"))).toBe("ACCEPTED");
    expect(computeOrderStatus(placedAt, null, 35, new Date("2026-12-27T10:05:00Z"))).toBe("PREPARING");
    expect(computeOrderStatus(placedAt, null, 35, new Date("2026-12-27T10:15:00Z"))).toBe("OUT_FOR_DELIVERY");
    expect(computeOrderStatus(placedAt, null, 35, new Date("2026-12-27T10:20:00Z"))).toBe("DELIVERED");
    expect(computeOrderStatus(placedAt, new Date("2026-12-27T10:01:00Z"), 35, new Date("2026-12-27T10:25:00Z"))).toBe("CANCELLED");
  });
});
