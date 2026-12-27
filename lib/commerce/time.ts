function parseHmToMinutes(hm: string): number {
  const [hStr, mStr] = hm.trim().split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    throw new Error(`Invalid time format: ${hm}`);
  }
  return h * 60 + m;
}

export function getIstMinutes(now: Date = new Date()): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

export function isRestaurantOpenNow(
  isOpen: boolean,
  openHours: string,
  now: Date = new Date()
): boolean {
  if (!isOpen) return false;
  const [startStr, endStr] = openHours.split("-");
  if (!startStr || !endStr) return false;

  const startMin = parseHmToMinutes(startStr);
  const endMin = parseHmToMinutes(endStr);
  const currentMin = getIstMinutes(now);

  if (endMin >= startMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Crosses midnight, e.g. 18:00-02:00
  return currentMin >= startMin || currentMin < endMin;
}
