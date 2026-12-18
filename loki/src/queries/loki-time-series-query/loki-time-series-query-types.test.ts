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

// TODO: This should be fixed globally in the test setup

vi.mock('echarts/core');

import type { TimeSeriesQueryContext } from '@perses-dev/plugin-system';
import type { DatasourceSpec, TimeSeriesData } from '@perses-dev/spec';
import type { Mock } from 'vitest';

import { LokiDatasource } from '../../datasources/loki-datasource';
import type { LokiDatasourceSpec } from '../../datasources/loki-datasource/loki-datasource-types';
import type { LokiQueryRangeParams } from '../../model/loki-client';
import type {
  LokiQueryRangeMatrixResponse,
  LokiQueryRangeResponse,
  LokiQueryResponse,
} from '../../model/loki-client-types';
import { LokiTimeSeriesQuery } from './LokiTimeSeriesQuery';

const datasource: LokiDatasourceSpec = {
  directUrl: '/test',
};

const lokiStubClient = LokiDatasource.createClient(datasource, {});

// Mock range query
lokiStubClient.queryRange = vi.fn(async () => {
  const stubResponse: LokiQueryRangeMatrixResponse = {
    status: 'success',
    data: {
      resultType: 'matrix',
      result: [
        {
          metric: {
            __name__: 'loki_up',
            service: 'api',
          },
          values: [[1686141338.877, '10']],
        },
      ],
    },
  };
  return stubResponse as LokiQueryRangeResponse;
});

// Mock instant query
lokiStubClient.query = vi.fn(async () => {
  const stubResponse: LokiQueryResponse = {
    status: 'success',
    data: {
      resultType: 'vector',
      result: [
        {
          metric: { __name__: 'loki_count', service: 'api' },
          value: [1686141338, '99'],
        },
      ],
    },
  };
  return stubResponse;
});

const getDatasourceClient: Mock = vi.fn(() => {
  return lokiStubClient;
});

const getDatasource: Mock = vi.fn((): DatasourceSpec<LokiDatasourceSpec> => {
  return {
    default: false,
    plugin: {
      kind: 'LokiDatasource',
      spec: datasource,
    },
  };
});

const createStubContext = (overrides?: Partial<TimeSeriesQueryContext>): TimeSeriesQueryContext => {
  const stubTimeSeriesContext: TimeSeriesQueryContext = {
    datasourceStore: {
      getDatasource: getDatasource,
      getDatasourceClient: getDatasourceClient,
      listDatasourceSelectItems: vi.fn(),
      getLocalDatasources: vi.fn(),
      setLocalDatasources: vi.fn(),
      getSavedDatasources: vi.fn(),
      setSavedDatasources: vi.fn(),
    },
    timeRange: {
      end: new Date('2025-01-01T00:00:00Z'),
      start: new Date('2024-12-25T00:00:00Z'),
    },
    variableState: {},
    ...overrides,
  };
  return stubTimeSeriesContext;
};

describe('LokiTimeSeriesQuery', () => {
  it('should properly resolve variable dependencies', () => {
    if (!LokiTimeSeriesQuery.dependsOn) throw new Error('dependsOn is not defined');
    const { variables } = LokiTimeSeriesQuery.dependsOn(
      {
        query: 'rate({service="$service", instance="$instance"}[5m])',
      },
      createStubContext(),
    );
    expect(variables).toEqual(['service', 'instance']);
  });

  it('should create initial options with empty query', () => {
    const initialOptions = LokiTimeSeriesQuery.createInitialOptions();
    expect(initialOptions).toEqual({ query: '' });
  });

  describe('instant mode', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('should call client.query() with end time as unix seconds and return vector series', async () => {
      const context = createStubContext({ mode: 'instant' });
      const result = await LokiTimeSeriesQuery.getTimeSeriesData(
        { query: 'count_over_time({service="api"} [1h])' },
        context,
      );

      expect(lokiStubClient.query).toHaveBeenCalledTimes(1);
      expect(lokiStubClient.queryRange).not.toHaveBeenCalled();
      const call = (lokiStubClient.query as Mock).mock.lastCall;
      if (!call) {
        throw new Error('Expected query to have been called');
      }
      const [callArgs] = call;
      expect(callArgs.time).toBe(Math.floor(context.timeRange.end.getTime() / 1000).toString());
      expect(result.series).toHaveLength(1);
      expect(result.series[0]?.values[0]?.[1]).toBe(99);
    });

    it('should return empty series with warning notice for streams resultType', async () => {
      (lokiStubClient.query as Mock).mockResolvedValueOnce({
        status: 'success',
        data: {
          resultType: 'streams',
          result: [{ stream: { service: 'api' }, values: [['1686141338000000000', 'log line']] }],
        },
      } as LokiQueryResponse);

      const context = createStubContext({ mode: 'instant' });
      const result = await LokiTimeSeriesQuery.getTimeSeriesData({ query: '{service="api"}' }, context);

      expect(result.series).toHaveLength(0);
      expect(result.metadata?.notices?.[0]?.type).toBe('warning');
      expect(result.metadata?.notices?.[0]?.message).toBe("log streams are not supported in 'instant' mode");
    });
  });

  describe('range mode step', () => {
    // Short enough for the suggested steps to exceed the max-data-points bound.
    const timeRange = {
      start: new Date('2026-01-01T12:00:07.450Z'),
      end: new Date('2026-01-01T14:00:07.450Z'),
    };

    const runRangeQuery = async (
      query: string,
      suggestedStepMs: number,
    ): Promise<{ result: TimeSeriesData; params: LokiQueryRangeParams }> => {
      const result = await LokiTimeSeriesQuery.getTimeSeriesData(
        { query },
        createStubContext({ timeRange, suggestedStepMs }),
      );
      const call = (lokiStubClient.queryRange as Mock).mock.lastCall;
      if (!call) {
        throw new Error('Expected queryRange to have been called');
      }
      return { result, params: call[0] };
    };

    beforeEach(() => {
      vi.clearAllMocks();
    });

    it.each([
      { suggestedStepMs: 75_000, step: '1m15s', stepMs: 75_000 },
      { suggestedStepMs: 90_000, step: '1m30s', stepMs: 90_000 },
      { suggestedStepMs: 15_200, step: '16s', stepMs: 16_000 },
      { suggestedStepMs: 3_600_000, step: '1h', stepMs: 3_600_000 },
    ])('reports the step it sends ($step) as stepMs', async ({ suggestedStepMs, step, stepMs }) => {
      const { result, params } = await runRangeQuery('count_over_time({service="api"}[5m])', suggestedStepMs);

      expect(params.step).toBe(step);
      expect(result.stepMs).toBe(stepMs);
    });

    it('aligns the start down and the end up to multiples of the step', async () => {
      const { result, params } = await runRangeQuery('count_over_time({service="api"}[5m])', 75_000);

      const alignedStart = Date.parse('2026-01-01T12:00:00Z');
      const alignedEnd = Date.parse('2026-01-01T14:01:15Z');
      expect(params.start).toBe(alignedStart.toString());
      expect(params.end).toBe(alignedEnd.toString());
      expect(result.timeRange).toEqual({ start: new Date(alignedStart), end: new Date(alignedEnd) });
    });

    it('keeps an end that is already a multiple of the step', async () => {
      const result = await LokiTimeSeriesQuery.getTimeSeriesData(
        { query: 'count_over_time({service="api"}[5m])' },
        createStubContext({
          timeRange: { start: new Date('2026-01-01T12:00:00Z'), end: new Date('2026-01-01T14:00:00Z') },
          suggestedStepMs: 75_000,
        }),
      );

      expect(result.timeRange?.end).toEqual(new Date('2026-01-01T14:00:00Z'));
    });

    it('extends an empty aligned range by one step', async () => {
      const instant = new Date('2026-01-01T12:00:00Z');
      const result = await LokiTimeSeriesQuery.getTimeSeriesData(
        { query: 'count_over_time({service="api"}[5m])' },
        createStubContext({ timeRange: { start: instant, end: instant }, suggestedStepMs: 75_000 }),
      );

      const params = (lokiStubClient.queryRange as Mock).mock.lastCall?.[0];
      const expectedEnd = instant.getTime() + 75_000;
      expect(params.start).toBe(instant.getTime().toString());
      expect(params.end).toBe(expectedEnd.toString());
      expect(result.timeRange).toEqual({ start: instant, end: new Date(expectedEnd) });
    });

    it('aligns on the same grid as the Prometheus plugin outside UTC', async () => {
      // UTC+5:30
      const offsetSpy = vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-330);

      try {
        const { result } = await runRangeQuery('count_over_time({service="api"}[5m])', 3_600_000);

        expect(result.timeRange).toEqual({
          start: new Date('2026-01-01T11:30:00Z'),
          end: new Date('2026-01-01T14:30:00Z'),
        });
      } finally {
        offsetSpy.mockRestore();
      }
    });

    it('replaces $__interval and $__interval_ms with the step', async () => {
      const { result, params } = await runRangeQuery(
        'sum_over_time({service="api"} | unwrap bytes [$__interval]) / ${__interval_ms}',
        75_000,
      );

      const expected = 'sum_over_time({service="api"} | unwrap bytes [1m15s]) / 75000';
      expect(params.query).toBe(expected);
      expect(result.metadata?.executedQueryString).toBe(expected);
    });

    it('replaces $__interval_ms without leaving it to the $__interval replacement', async () => {
      const { params } = await runRangeQuery('count_over_time({service="api"}[$__interval]) / $__interval_ms', 75_000);

      expect(params.query).toBe('count_over_time({service="api"}[1m15s]) / 75000');
    });

    it('replaces $__interval in instant mode too, and reports that step as stepMs', async () => {
      const result = await LokiTimeSeriesQuery.getTimeSeriesData(
        { query: 'count_over_time({service="api"}[$__interval])' },
        createStubContext({ timeRange, suggestedStepMs: 75_000, mode: 'instant' }),
      );

      expect((lokiStubClient.query as Mock).mock.lastCall?.[0].query).toBe('count_over_time({service="api"}[1m15s])');
      expect(result.stepMs).toBe(75_000);
    });
  });

  it('should use queryRange when mode is not set', async () => {
    vi.clearAllMocks();
    const context = createStubContext();
    await LokiTimeSeriesQuery.getTimeSeriesData({ query: 'count_over_time({service="api"} [1h])' }, context);

    expect(lokiStubClient.queryRange).toHaveBeenCalledTimes(1);
    expect(lokiStubClient.query).not.toHaveBeenCalled();
  });
});
