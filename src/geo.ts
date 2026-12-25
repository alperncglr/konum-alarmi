const EARTH_RADIUS_M = 6371000;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** İki koordinat arasındaki kuş uçuşu mesafe (metre), haversine formülü. */
export function distanceMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Haritaya çizilecek daire, GeoJSON çokgeni olarak. `radius` metre. */
export function circlePolygon(
  center: { latitude: number; longitude: number },
  radius: number,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const corners = 72;
  const lat = ((radius / EARTH_RADIUS_M) * 180) / Math.PI;
  const lon = lat / Math.cos(toRad(center.latitude));
  const ring = Array.from({ length: corners + 1 }, (_, i) => {
    const angle = ((i % corners) / corners) * 2 * Math.PI;
    return [center.longitude + lon * Math.sin(angle), center.latitude + lat * Math.cos(angle)];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  const km = (m / 1000).toFixed(m < 10000 ? 1 : 0).replace(/\.0$/, '');
  return `${km.replace('.', ',')} km`;
}
