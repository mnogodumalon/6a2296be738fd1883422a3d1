import type { EnrichedAntworten } from '@/types/enriched';
import type { Antworten, Fragen } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveDisplay(url: unknown, map: Map<string, any>, ...fields: string[]): string {
  if (!url) return '';
  const id = extractRecordId(url);
  if (!id) return '';
  const r = map.get(id);
  if (!r) return '';
  return fields.map(f => String(r.fields[f] ?? '')).join(' ').trim();
}

interface AntwortenMaps {
  fragenMap: Map<string, Fragen>;
}

export function enrichAntworten(
  antworten: Antworten[],
  maps: AntwortenMaps
): EnrichedAntworten[] {
  return antworten.map(r => ({
    ...r,
    frageName: resolveDisplay(r.fields.frage, maps.fragenMap, 'titel'),
    auswahlName: resolveDisplay(r.fields.auswahl, maps.fragenMap, 'titel'),
  }));
}
