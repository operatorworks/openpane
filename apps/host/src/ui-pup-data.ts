import { record, boundedText, count, utf8Bytes } from '@openpane/contracts/decode';

export const METRICS_CARD_LIMITS = { bytes: 65_536, series: 8, points: 400, label: 200, query: 4096 } as const;
export interface MetricsCardV1 {
  readonly schemaVersion: 1;
  readonly title: string;
  readonly query: string;
  readonly fromMs: number;
  readonly toMs: number;
  readonly fetchedAtMs: number;
  readonly series: readonly {
    readonly label: string;
    readonly unit: string | null;
    readonly points: readonly (readonly [number, number | null])[];
  }[];
}
export function parseMetricsCard(value: unknown): MetricsCardV1 {
  const input = record(value, ['schemaVersion', 'title', 'query', 'fromMs', 'toMs', 'fetchedAtMs', 'series']);
  if (input.schemaVersion !== 1) throw new Error('Unsupported metrics schema version');
  const fromMs = count(input.fromMs), toMs = count(input.toMs);
  if (fromMs > toMs) throw new Error('Invalid metrics time range');
  if (!Array.isArray(input.series) || input.series.length > METRICS_CARD_LIMITS.series) throw new Error('Invalid metrics series');
  const card: MetricsCardV1 = {
    schemaVersion: 1, title: boundedText(input.title, 200), query: boundedText(input.query, METRICS_CARD_LIMITS.query),
    fromMs, toMs, fetchedAtMs: count(input.fetchedAtMs),
    series: Array.from(input.series, (value: unknown) => {
      const series = record(value, ['label', 'unit', 'points']);
      if (!Array.isArray(series.points) || series.points.length > METRICS_CARD_LIMITS.points) throw new Error('Invalid metrics points');
      let previous = -1;
      const points = Array.from(series.points, (value: unknown): readonly [number, number | null] => {
        if (!Array.isArray(value) || value.length !== 2) throw new Error('Invalid metrics point');
        const time = count(value[0]);
        if (time <= previous) throw new Error('Metrics timestamps must be strictly increasing epoch milliseconds');
        previous = time;
        const point: unknown = value[1];
        if (point !== null && (typeof point !== 'number' || !Number.isFinite(point))) throw new Error('Invalid metrics value');
        return [time, point];
      });
      return { label: boundedText(series.label, 200), unit: series.unit === null ? null : boundedText(series.unit, 200), points };
    }),
  };
  if (utf8Bytes(JSON.stringify(card)) > METRICS_CARD_LIMITS.bytes) throw new Error('Metrics card exceeds byte limit');
  return card;
}
