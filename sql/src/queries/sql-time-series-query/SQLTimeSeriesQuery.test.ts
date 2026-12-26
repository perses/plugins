// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
// Always mock e-charts during test because of no valid jsdom

import { getCommonTimeScale, getTimeSeriesValues } from '@perses-dev/components';
import type { TimeSeriesData } from '@perses-dev/spec';
import type { Mock } from 'vitest';

import { SQLTimeSeriesQuery } from './SQLTimeSeriesQuery';

const context = {
  timeRange: { start: new Date('2026-01-25T10:00:00Z'), end: new Date('2026-01-25T11:00:00Z') },
  datasourceStore: {
    getDatasourceClient: async () => ({ options: { datasourceUrl: '/proxy' } }),
  },
} as unknown as Parameters<typeof SQLTimeSeriesQuery.getTimeSeriesData>[1];

async function query(
  columns: Array<[name: string, type: string]>,
  rows: Array<Record<string, unknown>>,
  spec: { labelColumns?: string[]; valueColumns?: string[] } = {},
): Promise<Array<{ name: string; labels?: Record<string, string> }>> {
  global.fetch = vi.fn() as typeof fetch;
  (global.fetch as Mock).mockResolvedValue({
    ok: true,
    json: async () => ({ columns: columns.map(([name, type]) => ({ name, type })), rows }),
  });
  const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1', ...spec }, context);
  return data.series.map(({ name, labels }) => ({ name, labels }));
}

// The time range of the context is 1h, which makes the query interval 3s
async function queryRowsEvery(seconds: number): Promise<TimeSeriesData> {
  global.fetch = vi.fn() as typeof fetch;
  (global.fetch as Mock).mockResolvedValue({
    ok: true,
    json: async () => ({
      columns: [
        { name: 'time', type: 'DATETIME' },
        { name: 'value', type: 'DECIMAL' },
      ],
      rows: [0, 1, 2].map((i) => ({
        time: new Date(context.timeRange.start.getTime() + i * seconds * 1000).toISOString(),
        value: '1',
      })),
    }),
  });
  return SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, context);
}

// Seconds after the start of the time range of the context
async function queryRowsAt(offsets: number[]): Promise<TimeSeriesData> {
  global.fetch = vi.fn() as typeof fetch;
  (global.fetch as Mock).mockResolvedValue({
    ok: true,
    json: async () => ({
      columns: [
        { name: 'time', type: 'DATETIME' },
        { name: 'value', type: 'DECIMAL' },
      ],
      rows: offsets.map((s) => ({
        time: new Date(context.timeRange.start.getTime() + s * 1000).toISOString(),
        value: '1',
      })),
    }),
  });
  return SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, context);
}

async function sentQuery(sql: string, variableState: Record<string, unknown>): Promise<string> {
  global.fetch = vi.fn() as typeof fetch;
  (global.fetch as Mock).mockResolvedValue({ ok: true, json: async () => ({ columns: [], rows: [] }) });
  await SQLTimeSeriesQuery.getTimeSeriesData({ query: sql }, {
    ...context,
    variableState,
  } as unknown as typeof context);
  return JSON.parse((global.fetch as Mock).mock.calls[0]?.[1].body).query;
}

describe('SQLTimeSeriesQuery', () => {
  it('skips the rows without a valid timestamp', async () => {
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        columns: [
          { name: 'time', type: 'TIMESTAMP' },
          { name: 'value', type: 'DECIMAL' },
        ],
        rows: [
          { time: null, value: '1' },
          { time: '2026-01-25T10:05:00Z', value: '2' },
        ],
      }),
    });

    const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, context);

    expect(data.series[0]?.values).toEqual([[Date.parse('2026-01-25T10:05:00Z'), 2]]);
  });

  it('resolves dashboard variables in the query and the datasource', async () => {
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({ ok: true, json: async () => ({ columns: [], rows: [] }) });
    const getDatasourceClient = vi.fn(async () => ({ options: { datasourceUrl: '/proxy' } }));
    const variableContext = {
      ...context,
      datasourceStore: {
        getDatasourceClient,
        listDatasourceSelectItems: async () => [
          { items: [{ name: 'metrics-db', selector: { kind: 'SQLDatasource', name: 'metrics-db' } }] },
        ],
      },
      variableState: {
        db: { value: 'metrics-db', loading: false },
        host: { value: 'web-1', loading: false },
      },
    } as unknown as typeof context;

    await SQLTimeSeriesQuery.getTimeSeriesData(
      { query: "SELECT 1 WHERE host = '$host'", datasource: '$db' },
      variableContext,
    );

    expect(getDatasourceClient).toHaveBeenCalledWith({ kind: 'SQLDatasource', name: 'metrics-db' });
    expect(JSON.parse((global.fetch as Mock).mock.calls[0]?.[1].body)).toEqual({
      query: "SELECT 1 WHERE host = 'web-1'",
    });
    expect(SQLTimeSeriesQuery.dependsOn?.({ query: 'SELECT $host', datasource: '$db' }, variableContext)).toEqual({
      variables: ['host', 'db'],
    });
  });

  it('reads timestamps without a time zone as UTC', async () => {
    vi.stubEnv('TZ', 'Europe/Berlin');
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        columns: [
          { name: 'time', type: 'DATETIME' },
          { name: 'value', type: 'DECIMAL' },
        ],
        rows: [{ time: '2026-01-25 10:05:00.250', value: '2' }],
      }),
    });

    const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, context);

    expect(data.series[0]?.values).toEqual([[Date.UTC(2026, 0, 25, 10, 5, 0, 250), 2]]);
    vi.unstubAllEnvs();
  });

  it('uses the spacing of the data as step when it is wider than the query interval', async () => {
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        columns: [
          { name: 'time', type: 'DATETIME' },
          { name: 'value', type: 'DECIMAL' },
        ],
        rows: ['10:00', '10:01', '10:03'].map((time) => ({ time: `2026-01-25T${time}:00Z`, value: '1' })),
      }),
    });

    const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, context);

    // A step narrower than the data would make the chart draw a gap between every two points.
    expect(data.stepMs).toBe(60_000);
  });

  describe('irregularly spaced rows', () => {
    // Seconds after the start of the time range. Two of the rows are only 20ms apart.
    const offsets = [60, 60.02, 370, 655, 980, 1270, 1600];
    const startMs = context.timeRange.start.getTime();

    beforeEach(() => {
      global.fetch = vi.fn() as typeof fetch;
      (global.fetch as Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          columns: [
            { name: 'time', type: 'DATETIME' },
            { name: 'value', type: 'DECIMAL' },
          ],
          rows: offsets.map((s) => ({ time: new Date(startMs + s * 1000).toISOString(), value: String(s) })),
        }),
      });
    });

    it('draws one connected line, with every value close to its time', async () => {
      const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, context);

      const stepMs = data.stepMs!;
      const { start, end } = data.timeRange!;
      // What the time series chart draws: a value or a gap for every step of the time range
      const drawn = getTimeSeriesValues(data.series[0]!, {
        startMs: start.getTime(),
        endMs: end.getTime(),
        stepMs,
        rangeMs: end.getTime() - start.getTime(),
      });
      const first = drawn.findIndex(([, value]) => value !== null);
      const last = drawn.length - 1 - drawn.toReversed().findIndex(([, value]) => value !== null);
      const line = drawn.slice(first, last + 1);

      expect(line.filter(([, value]) => value === null)).toEqual([]);
      expect(line.length).toBeGreaterThan(1);
      for (const [drawnAt, value] of line) {
        expect(Math.abs(drawnAt - (startMs + Number(value) * 1000))).toBeLessThan(stepMs);
      }
    });

    it('keeps every row for an instant query, as a table lists them', async () => {
      const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, { ...context, mode: 'instant' });

      expect(data.series[0]!.values.map(([, value]) => value)).toEqual(offsets);
    });
  });

  it('keeps the grid of a chart with several queries at least as wide as the query interval', async () => {
    // The chart uses the greatest common divisor of the steps of its queries
    const scale = getCommonTimeScale([await queryRowsEvery(437.123), await queryRowsEvery(512.877)]);

    expect(scale!.stepMs).toBeGreaterThanOrEqual(3000);
  });

  describe('label columns', () => {
    const time = '2026-01-25T10:00:00Z';

    it('splits the series by the values of a text column', async () => {
      const series = await query(
        [
          ['time', 'DATETIME'],
          ['host', 'VARCHAR'],
          ['cpu', 'DECIMAL'],
        ],
        [
          { time, host: 'web-1', cpu: '1' },
          { time, host: 'web-2', cpu: '2' },
        ],
      );

      expect(series).toEqual([
        { name: 'cpu{host="web-1"}', labels: { host: 'web-1', __name__: 'cpu' } },
        { name: 'cpu{host="web-2"}', labels: { host: 'web-2', __name__: 'cpu' } },
      ]);
    });

    it('treats a text column holding digits as a label', async () => {
      const series = await query(
        [
          ['time', 'TIMESTAMPTZ'],
          ['status', 'TEXT'],
          ['requests', 'INT8'],
        ],
        [{ time, status: '200', requests: 5 }],
      );

      expect(series.map((s) => s.name)).toEqual(['requests{status="200"}']);
    });

    // MySQL and MariaDB report these for functions such as JSON_UNQUOTE and CONCAT
    it.each(['TINYTEXT', 'MEDIUMTEXT', 'LONGTEXT'])('treats a %s column holding digits as a label', async (type) => {
      const series = await query(
        [
          ['time', 'DATETIME'],
          ['status', type],
          ['requests', 'INT'],
        ],
        [{ time, status: '200', requests: 5 }],
      );

      expect(series.map((s) => s.name)).toEqual(['requests{status="200"}']);
    });

    it.each([undefined, ['host']])(
      'leaves other date and time columns out (labelColumns: %s)',
      async (labelColumns) => {
        const series = await query(
          [
            ['time', 'DATETIME'],
            ['updated_at', 'DATETIME'],
            ['host', 'VARCHAR'],
            ['cpu', 'DECIMAL'],
          ],
          [{ time, updated_at: time, host: 'web-1', cpu: '1' }],
          { labelColumns },
        );

        expect(series.map((s) => s.name)).toEqual(['cpu{host="web-1"}']);
      },
    );

    it('does not read a value from a text which only starts with a number', async () => {
      const series = await query(
        [
          ['time', 'DATETIME'],
          ['address', 'VARCHAR'],
          ['status', 'INT'],
          ['requests', 'INT'],
        ],
        [{ time, address: '10.0.0.1', status: 200, requests: 3 }],
        { labelColumns: ['status'] },
      );

      expect(series.map((s) => s.name)).toEqual(['requests{status="200"}']);
    });

    it('keeps a numeric column holding NaN a value column', async () => {
      const series = await query(
        [
          ['time', 'TIMESTAMPTZ'],
          ['ratio', 'NUMERIC'],
        ],
        [
          { time, ratio: 'NaN' },
          { time: '2026-01-25T10:01:00Z', ratio: '2' },
        ],
      );

      expect(series.map((s) => s.name)).toEqual(['ratio']);
    });

    it('treats a column with non-numeric values as a label, whatever its type is called', async () => {
      const series = await query(
        [
          ['time', 'TIMESTAMPTZ'],
          ['state', '16385'],
          ['active', 'BOOL'],
          ['total', 'NUMERIC'],
        ],
        [{ time, state: 'idle', active: true, total: '3' }],
      );

      expect(series.map((s) => s.name)).toEqual(['total{state="idle", active="true"}']);
    });

    it('keeps the columns chosen in the spec', async () => {
      const columns: Array<[string, string]> = [
        ['time', 'DATETIME'],
        ['code', 'VARCHAR'],
        ['value', 'INT'],
      ];
      const rows = [{ time, code: '7', value: 1 }];

      const asValue = await query(columns, rows, { valueColumns: ['code'] });
      const asLabel = await query(columns, rows, { labelColumns: ['value'] });

      expect(asValue.map((s) => s.name)).toEqual(['code']);
      expect(asLabel.map((s) => s.name)).toEqual(['code{value="1"}']);
    });
  });

  it.each([
    ['iso8601', "ts >= '2026-01-25T10:00:00.000Z' AND '2026-01-25T11:00:00.000Z'"],
    ['unix', 'ts >= 1769335200 AND 1769338800'],
    ['unix_ms', 'ts >= 1769335200000 AND 1769338800000'],
  ] as const)('writes the time macros in the %s format of the time column', async (timeFormat, expected) => {
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({ ok: true, json: async () => ({ columns: [], rows: [] }) });

    await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'ts >= $__timeFrom AND ${__timeTo}', timeFormat }, context);

    expect(JSON.parse((global.fetch as Mock).mock.calls[0]?.[1].body).query).toBe(expected);
  });

  describe('variables', () => {
    it('quotes the values of a multi-value variable', async () => {
      const sent = await sentQuery('host IN ($host)', { host: { value: ['a', 'b'], loading: false } });

      expect(sent).toBe("host IN ('a','b')");
    });

    it('lets a variable name the column of a macro', async () => {
      const sent = await sentQuery('$__timeFilter($column)', { column: { value: 'ts', loading: false } });

      expect(sent).toBe("ts BETWEEN '2026-01-25T10:00:00.000Z' AND '2026-01-25T11:00:00.000Z'");
    });
  });

  it.each([
    [undefined, 3],
    [1, 3],
    [-5, 3],
    [60, 60],
  ])('takes a minimum step of %s as the lower bound of the interval', async (minStep, seconds) => {
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({ ok: true, json: async () => ({ columns: [], rows: [] }) });

    await SQLTimeSeriesQuery.getTimeSeriesData({ query: '$__interval', minStep }, context);

    expect(JSON.parse((global.fetch as Mock).mock.calls[0]?.[1].body).query).toBe(String(seconds));
  });

  it('leaves no empty step between regular rows whose spacing is not a multiple of the interval', async () => {
    // Rows every 10s, while the interval is 3s: a step of 9s would miss a row every ninth time
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        columns: [
          { name: 'time', type: 'DATETIME' },
          { name: 'value', type: 'DECIMAL' },
        ],
        rows: Array.from({ length: 360 }, (_, i) => ({
          time: new Date(context.timeRange.start.getTime() + i * 10_000).toISOString(),
          value: '1',
        })),
      }),
    });

    const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, context);

    expect(data.stepMs).toBe(12_000);
    const steps = data.series[0]!.values.map(([time]) =>
      Math.ceil((time - context.timeRange.start.getTime()) / 12_000),
    );
    expect(steps).toEqual(steps.map((_, i) => i));
  });

  it('leaves no empty step between regular rows which are many intervals apart', async () => {
    const data = await queryRowsAt(Array.from({ length: 12 }, (_, i) => 290 + i * 300));

    expect(data.stepMs).toBe(300_000);
    const steps = data.series[0]!.values.map(([time]) =>
      Math.ceil((time - context.timeRange.start.getTime()) / data.stepMs!),
    );
    expect(steps).toEqual(steps.map((_, i) => i + 1));
  });

  it('draws the newest row when its step ends after the time range', async () => {
    // Rows every 21s up to 5s before the end of the hour, which is not a multiple of 21s
    const data = await queryRowsAt(Array.from({ length: 10 }, (_, i) => 3595 - (9 - i) * 21));

    const scale = getCommonTimeScale([data])!;
    const drawn = getTimeSeriesValues(data.series[0]!, scale).filter(([, value]) => value !== null);

    expect(drawn).toHaveLength(10);
    expect(drawn.at(-1)![0]).toBeLessThanOrEqual(scale.endMs);
  });

  it('lists a value once when the result has its column twice', async () => {
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        columns: [
          { name: 'time', type: 'DATETIME' },
          { name: 'value', type: 'INT' },
          { name: 'value', type: 'INT' },
        ],
        rows: [{ time: '2026-01-25T10:05:00Z', value: 1 }],
      }),
    });

    const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, { ...context, mode: 'instant' });

    expect(data.series[0]!.values).toHaveLength(1);
  });

  it('does not let rows outside of the range shift or flood the chart', async () => {
    global.fetch = vi.fn() as typeof fetch;
    (global.fetch as Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        columns: [
          { name: 'time', type: 'DATETIME' },
          { name: 'value', type: 'DECIMAL' },
        ],
        rows: ['09:00', '09:30', '10:00', '10:30', '23:00'].map((time, i) => ({
          time: `2026-01-25T${time}:00Z`,
          value: String(i),
        })),
      }),
    });

    const data = await SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, context);

    // The last row up to the start stands for it, the one of the evening is dropped
    expect(data.series[0]!.values.map(([, value]) => value)).toEqual([2, 3]);
  });

  describe('time column', () => {
    const time = '2026-01-25T10:05:00Z';

    it.each([
      [
        'the usual name over one containing it',
        [
          ['response_time_ms', 'INT4'],
          ['time', 'TIMESTAMPTZ'],
        ],
        'response_time_ms',
      ],
      [
        'the date type over a name containing a keyword',
        [
          ['uptime', 'INT8'],
          ['ts', 'TIMESTAMPTZ'],
        ],
        'uptime',
      ],
    ] as const)('prefers %s', async (_, columns, value) => {
      const row = Object.fromEntries(columns.map(([name, type]) => [name, type === 'TIMESTAMPTZ' ? time : 7]));

      const series = await query(
        [...columns].map(([name, type]) => [name, type]),
        [row],
      );

      expect(series.map((s) => s.name)).toEqual([value]);
    });

    it('reports a time column that the result does not have', async () => {
      global.fetch = vi.fn() as typeof fetch;
      (global.fetch as Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ columns: [{ name: 'time', type: 'DATETIME' }], rows: [{ time }] }),
      });

      await expect(
        SQLTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1', timeColumn: 'ts' }, context),
      ).rejects.toThrow('Time column "ts" not found in query result');
    });
  });

  it('drops the columns without a single number', async () => {
    const series = await query(
      [
        ['time', 'DATETIME'],
        ['code', 'INT'],
        ['server', 'VARCHAR'],
        ['requests', 'INT'],
      ],
      [{ time: '2026-01-25T10:00:00Z', code: 200, server: 'web-1', requests: 3 }],
      { labelColumns: ['code'] },
    );

    expect(series.map((s) => s.name)).toEqual(['requests{code="200"}']);
  });
});
