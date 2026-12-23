import * as Location from 'expo-location';
import { distanceMeters } from './geo';

export type Coord = { latitude: number; longitude: number };
export type Place = Coord & { id: string; name: string; detail: string };

/** iPhone'un kendi adres araması tek sonuç verdiği için ücretsiz ve anahtarsız OpenStreetMap araması. */
const SEARCH_URL = 'https://photon.komoot.io/api';
const MAX_RESULTS = 6;
const TIMEOUT_MS = 6000;

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: Partial<
    Record<
      'osm_type' | 'name' | 'street' | 'housenumber' | 'locality' | 'district' | 'city' | 'county' | 'state',
      string
    >
  > & { osm_id?: number };
};

function toPlace({ geometry, properties: p }: Feature): Place | null {
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  const name = p.name || street;
  if (!name) return null;
  const parts = [p.name ? street : '', p.locality ?? p.district, p.city ?? p.county, p.state];
  const [longitude, latitude] = geometry.coordinates;
  return {
    id: `${p.osm_type}${p.osm_id}`,
    name,
    detail: parts.filter((part, i) => part && part !== name && parts.indexOf(part) === i).join(', '),
    latitude,
    longitude,
  };
}

/** Aynı durak haritada yön başına ayrı kayıtlı olabilir; yan yana duran adaşlardan biri yeter. */
function withoutTwins(places: Place[]) {
  return places.filter(
    (p, i) =>
      !places.slice(0, i).some((q) => q.id === p.id || (q.name === p.name && distanceMeters(p, q) < 150)),
  );
}

/** Yazılana uyan yerler. `near` çevresindekiler öne çıkar; konum yaklaşık 10 km'ye yuvarlanarak gönderilir. */
export async function searchPlaces(text: string, near: Coord, signal?: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({
    q: text,
    limit: String(MAX_RESULTS * 2),
    lang: 'default',
    lat: near.latitude.toFixed(1),
    lon: near.longitude.toFixed(1),
  });
  const timeout = new AbortController();
  const stop = () => timeout.abort();
  const timer = setTimeout(stop, TIMEOUT_MS);
  signal?.addEventListener('abort', stop);
  try {
    const res = await fetch(`${SEARCH_URL}?${params}`, { signal: timeout.signal });
    if (!res.ok) throw new Error(`Arama servisi ${res.status} döndürdü`);
    const { features } = (await res.json()) as { features: Feature[] };
    return withoutTwins(features.map(toPlace).filter((p) => p !== null)).slice(0, MAX_RESULTS);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/** Arama servisi yanıt vermezse telefonun kendi araması. */
export async function geocode(text: string): Promise<Place[]> {
  const found = await Location.geocodeAsync(text);
  return found
    .slice(0, MAX_RESULTS)
    .map(({ latitude, longitude }, i) => ({
      id: `telefon${i}`,
      name: text,
      detail: '',
      latitude,
      longitude,
    }));
}
