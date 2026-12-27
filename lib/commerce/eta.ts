const CITY_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function computeTravelMinutes(
  city: string,
  restaurantLat: number,
  restaurantLng: number
): number {
  const center = CITY_CENTROIDS[city.trim().toLowerCase()];
  if (!center) return 15;
  const distKm = haversineKm(
    center.lat,
    center.lng,
    restaurantLat,
    restaurantLng
  );
  // 20 km/h (3 min/km) + 5 min pickup buffer, capped between 5 and 40 mins
  const raw = Math.round(distKm * 3 + 5);
  return Math.max(5, Math.min(40, raw));
}

export function computeEtaMinutes(
  prepMinutes: number,
  travelMinutes: number
): number {
  return prepMinutes + travelMinutes;
}
