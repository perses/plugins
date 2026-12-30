// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// https://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { STATUS_CODES } from 'http';

import type {
  AzureMetricsBatchApiErrorResponseBody,
  AzureMetricsBatchApiSuccessResponseBody,
  AzureMetricsBatchQueryRequestOptions,
  Metric,
  Value,
} from './azure-regional-metrics-datasource-types';
import { AzureRegionalMetricsDatasource } from './AzureRegionalMetricsDatasource';
import {
  AZURE_METRICS_BATCH_MAX_REQUESTS_PER_QUERY_DEFAULT,
  AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH,
} from './constants';

const fetchMock = vi.spyOn(globalThis, 'fetch');

function mockOkResponse(response: AzureMetricsBatchApiSuccessResponseBody, status = 200): Response {
  return new Response(JSON.stringify(response), {
    status,
    statusText: STATUS_CODES[status],
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockErrorResponse(response?: AzureMetricsBatchApiErrorResponseBody, status = 400): Response {
  return new Response(JSON.stringify(response), {
    status,
    statusText: STATUS_CODES[status],
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockValue(resourceid: string): Value {
  return {
    starttime: '2024-01-01T00:00:00.000Z',
    endtime: '2024-01-01T01:00:00.000Z',
    interval: 'PT1H',
    value: [],
    namespace: 'Microsoft.Compute/virtualMachines',
    resourceregion: 'eastus',
    resourceid,
  };
}

function mockMetric(name: string, errorCode?: string, errorMessage?: string): Metric {
  return {
    id: `/metric/${name}`,
    type: 'Microsoft.Insights/metrics',
    name: { value: name, localizedValue: name },
    displayDescription: '',
    unit: 'Percent',
    timeseries: [],
    errorCode,
    errorMessage,
  };
}

// Simulates a real fetch: stays in flight until the signal aborts, then rejects with the signal's reason.
function pendingUntilAborted(_url: unknown, init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const signal = init?.signal;
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    signal?.addEventListener('abort', () => reject(signal.reason));
  });
}

const baseRequestOptions: AzureMetricsBatchQueryRequestOptions = {
  subscriptionId: '00000000-0000-0000-0000-000000000000',
  resourceIds: ['/resource/1'],
  queryParameters: {
    metricNames: ['Percentage CPU'],
    metricNamespace: 'Microsoft.Compute/virtualMachines',
    startTime: new Date('2024-01-01T00:00:00.000Z'),
    endTime: new Date('2024-01-01T01:00:00.000Z'),
  },
};

describe('AzureRegionalMetricsDatasource.createClient', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  afterAll(() => {
    fetchMock.mockRestore();
  });

  it('throws when no directUrl or proxyUrl is available', () => {
    expect(() => AzureRegionalMetricsDatasource.createClient({}, {})).toThrow(
      'No URL specified for AzureRegionalMetricsDatasource client. You can use directUrl in the spec to configure it.',
    );
  });

  it('falls back to proxyUrl when directUrl is not specified', async () => {
    fetchMock.mockResolvedValue(mockOkResponse({ values: [] }));
    const client = AzureRegionalMetricsDatasource.createClient({}, { proxyUrl: 'http://proxy:8080' });

    await client.metricsBatchQuery(baseRequestOptions);

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(
      url.startsWith('http://proxy:8080/subscriptions/00000000-0000-0000-0000-000000000000/metrics:getBatch?'),
    ).toBe(true);
  });

  it('prefers directUrl over proxyUrl', async () => {
    fetchMock.mockResolvedValue(mockOkResponse({ values: [] }));
    const client = AzureRegionalMetricsDatasource.createClient(
      { directUrl: 'http://direct.example' },
      { proxyUrl: 'http://proxy:8080' },
    );

    await client.metricsBatchQuery(baseRequestOptions);

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(
      url.startsWith('http://direct.example/subscriptions/00000000-0000-0000-0000-000000000000/metrics:getBatch?'),
    ).toBe(true);
  });

  it('builds the request URL with only the parameters that are provided', async () => {
    fetchMock.mockResolvedValue(mockOkResponse({ values: [] }));
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    await client.metricsBatchQuery({
      ...baseRequestOptions,
      queryParameters: {
        ...baseRequestOptions.queryParameters,
        aggregations: ['average', 'maximum'],
        filter: "resourceGroup eq 'rg-1'",
        interval: 'PT5M',
        orderBy: 'average asc',
        rollupBy: 'region',
        top: 10,
      },
    });

    const [url] = fetchMock.mock.calls[0] as [string];
    const params = new URL(url).searchParams;
    expect(params.get('metricnames')).toBe('Percentage CPU');
    expect(params.get('metricnamespace')).toBe('Microsoft.Compute/virtualMachines');
    expect(params.get('aggregation')).toBe('average,maximum');
    expect(params.get('filter')).toBe("resourceGroup eq 'rg-1'");
    expect(params.get('interval')).toBe('PT5M');
    expect(params.get('orderby')).toBe('average asc');
    expect(params.get('rollupby')).toBe('region');
    expect(params.get('starttime')).toBe('2024-01-01T00:00:00.000Z');
    expect(params.get('endtime')).toBe('2024-01-01T01:00:00.000Z');
    expect(params.get('top')).toBe('10');
  });

  it('omits optional parameters when not provided', async () => {
    fetchMock.mockResolvedValue(mockOkResponse({ values: [] }));
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    await client.metricsBatchQuery(baseRequestOptions);

    const [url] = fetchMock.mock.calls[0] as [string];
    const params = new URL(url).searchParams;
    expect(params.has('aggregations')).toBe(false);
    expect(params.has('filter')).toBe(false);
    expect(params.has('interval')).toBe(false);
    expect(params.has('orderby')).toBe(false);
    expect(params.has('rollupby')).toBe(false);
    expect(params.has('top')).toBe(false);
  });

  it('sends a POST request with the resource ids in the body', async () => {
    fetchMock.mockResolvedValue(mockOkResponse({ values: [] }));
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    await client.metricsBatchQuery({ ...baseRequestOptions, resourceIds: ['/resource/1', '/resource/2'] });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ resourceids: ['/resource/1', '/resource/2'] });
  });

  it('splits resource ids into batches and combines the responses', async () => {
    const resourceIds = Array.from(
      { length: AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH + 1 },
      (_, i) => `/resource/${i}`,
    );
    const firstBatchIds = resourceIds.slice(0, AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH);
    const secondBatchIds = resourceIds.slice(AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH);
    fetchMock
      .mockResolvedValueOnce(mockOkResponse({ values: firstBatchIds.map(mockValue) }))
      .mockResolvedValueOnce(mockOkResponse({ values: secondBatchIds.map(mockValue) }));
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.metricsBatchQuery({ ...baseRequestOptions, resourceIds });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    const secondBody = JSON.parse((fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string);
    expect(firstBody.resourceids).toHaveLength(AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH);
    expect(secondBody.resourceids).toHaveLength(1);
    expect(result.values).toEqual([...firstBatchIds.map(mockValue), ...secondBatchIds.map(mockValue)]);
    expect(result.warnings).toBeUndefined();
  });

  it('warns when the number of batches is truncated by maxRequestsPerQuery', async () => {
    const resourceIds = Array.from(
      { length: AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH + 1 },
      (_, i) => `/resource/${i}`,
    );
    fetchMock.mockResolvedValue(mockOkResponse({ values: [] }));
    const client = AzureRegionalMetricsDatasource.createClient(
      { directUrl: 'http://direct.example', maxRequestsPerQuery: 1 },
      {},
    );

    const result = await client.metricsBatchQuery({ ...baseRequestOptions, resourceIds });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.warnings).toEqual(['Query result truncated due to datasource max requests per query limit.']);
  });

  it('uses the default max requests per query when not specified', async () => {
    const resourceIds = Array.from(
      {
        length: AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH * AZURE_METRICS_BATCH_MAX_REQUESTS_PER_QUERY_DEFAULT + 1,
      },
      (_, i) => `/resource/${i}`,
    );
    fetchMock.mockImplementation(() => Promise.resolve(mockOkResponse({ values: [] })));
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.metricsBatchQuery({ ...baseRequestOptions, resourceIds });

    expect(fetchMock).toHaveBeenCalledTimes(AZURE_METRICS_BATCH_MAX_REQUESTS_PER_QUERY_DEFAULT);
    expect(result.warnings).toEqual(['Query result truncated due to datasource max requests per query limit.']);
  });

  it('warns for each metric Azure reports an error for, including the error message when present', async () => {
    const resourceNames = ['/resource/1', '/resource/2'];
    const values = resourceNames.map((resourceName) => {
      return {
        ...mockValue(resourceName),
        value: [
          // Usually, if a bad metric name is provided Azure will fail the whole request. But just for argument's sake...
          mockMetric('Percentage CPU', 'BadRequest', 'Metric not supported'),
          mockMetric('Network In', 'InternalError'),
        ],
      };
    });
    fetchMock.mockResolvedValue(
      mockOkResponse({
        values,
      }),
    );
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.metricsBatchQuery(baseRequestOptions);

    expect(result.values).toHaveLength(2);
    expect(result.warnings).toEqual([
      `Error on metric 'Percentage CPU': BadRequest - Metric not supported (for resource(s) '${resourceNames[0]}' + 1 more)`,
      `Error on metric 'Network In': InternalError (for resource(s) '${resourceNames[0]}' + 1 more)`,
    ]);
  });

  it('does not warn for metrics without an error code or with a Success error code', async () => {
    fetchMock.mockResolvedValue(
      mockOkResponse({
        values: [
          {
            ...mockValue('/resource/1'),
            value: [mockMetric('Percentage CPU'), mockMetric('Network In', 'Success')],
          },
        ],
      }),
    );
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.metricsBatchQuery(baseRequestOptions);

    expect(result.warnings).toBeUndefined();
  });

  it('identifies the batch that contained the failed metric', async () => {
    const resourceIds = Array.from(
      { length: AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH + 1 },
      (_, i) => `/resource/${i}`,
    );
    const lastResourceId = resourceIds[resourceIds.length - 1]!;
    fetchMock
      .mockResolvedValueOnce(
        mockOkResponse({
          values: resourceIds.slice(0, AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH).map(mockValue),
        }),
      )
      .mockResolvedValueOnce(
        mockOkResponse({
          values: [{ ...mockValue(lastResourceId), value: [mockMetric('Percentage CPU', 'error', 'error')] }],
        }),
      );
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.metricsBatchQuery({ ...baseRequestOptions, resourceIds });

    expect(result.warnings).toEqual([
      `Error on metric 'Percentage CPU': error - error (for resource(s) '${lastResourceId}')`,
    ]);
  });

  it('combines failed metric warnings with failed batch warnings when some batches succeed', async () => {
    const resourceIds = Array.from(
      { length: AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH + 1 },
      (_, i) => `/resource/${i}`,
    );
    fetchMock
      .mockResolvedValueOnce(
        mockOkResponse({
          values: [
            {
              ...mockValue('/resource/0'),
              value: [mockMetric('Percentage CPU', 'BadRequest', 'error'), mockMetric('Memory', 'Failed', 'error')],
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        mockErrorResponse({ error: { code: 'InvalidRequest', message: 'Bad batch', target: '???' } }),
      );
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.metricsBatchQuery({
      ...baseRequestOptions,
      resourceIds,
      queryParameters: {
        ...baseRequestOptions.queryParameters,
        metricNames: [...baseRequestOptions.queryParameters.metricNames, 'Memory'],
      },
    });

    expect(result.values).toHaveLength(1);
    expect(result.warnings).toEqual([
      `Error on metric 'Percentage CPU': BadRequest - error (for resource(s) '${resourceIds[0]}')`,
      `Error on metric 'Memory': Failed - error (for resource(s) '${resourceIds[0]}')`,
      `Failure on batch(es) 2: Azure metrics batch request failed with status 400: InvalidRequest - Bad batch`,
    ]);
  });

  it('returns results from successful batches and warns about failed batches when only some batches fail', async () => {
    const resourceIds = Array.from(
      { length: AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH * 3 + 1 },
      (_, i) => `/resource/${i}`,
    );
    const firstBatchIds = resourceIds.slice(0, AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH);
    const thirdBatchIds = resourceIds.slice(AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH * 2);
    fetchMock
      .mockResolvedValueOnce(mockOkResponse({ values: firstBatchIds.map(mockValue) }))
      .mockResolvedValueOnce(
        mockErrorResponse({ error: { code: 'InvalidRequest', message: 'Bad batch', target: '???' } }),
      )
      .mockResolvedValueOnce(
        mockErrorResponse({ error: { code: 'InvalidRequest', message: 'Bad batch', target: '???' } }),
      )
      .mockResolvedValueOnce(mockOkResponse({ values: thirdBatchIds.map(mockValue) }));
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.metricsBatchQuery({ ...baseRequestOptions, resourceIds });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(result.values).toEqual([...firstBatchIds.map(mockValue), ...thirdBatchIds.map(mockValue)]);
    expect(result.warnings).toEqual([
      `Failure on batch(es) 2,3: Azure metrics batch request failed with status 400: InvalidRequest - Bad batch`,
    ]);
  });

  it('throws an error including the Azure error code and message on failure', async () => {
    fetchMock.mockResolvedValue(
      mockErrorResponse({ error: { code: 'InvalidRequest', message: 'Invalid metric name', target: '???' } }),
    );
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    await expect(client.metricsBatchQuery(baseRequestOptions)).rejects.toThrow(
      'Azure metrics batch request failed with status 400: InvalidRequest - Invalid metric name',
    );
  });

  it('throws a generic error when the error response body cannot be parsed', async () => {
    fetchMock.mockResolvedValue(mockErrorResponse(undefined, 500));
    const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    await expect(client.metricsBatchQuery(baseRequestOptions)).rejects.toThrow(
      'Azure metrics batch request failed with status 500',
    );
  });

  it("ignores the custom fetch provided via options and uses the plugin's preferred fetch implementation", async () => {
    // The default fetch implementation in Perses which is provided through this option does not know how to
    // parse the error responses from Azure correctly and thus should not be used.
    const customFetch = vi.fn().mockResolvedValue(mockOkResponse({ values: [] }));
    fetchMock.mockResolvedValue(mockOkResponse({ values: [] }));
    const client = AzureRegionalMetricsDatasource.createClient(
      { directUrl: 'http://direct.example' },
      { fetch: customFetch },
    );

    await client.metricsBatchQuery(baseRequestOptions);

    expect(customFetch).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalled();
  });

  describe('abort signal', () => {
    it('passes the abort signal to fetch', async () => {
      fetchMock.mockResolvedValue(mockOkResponse({ values: [] }));
      const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});
      const controller = new AbortController();

      await client.metricsBatchQuery(baseRequestOptions, controller.signal);

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(init.signal).toBe(controller.signal);
    });

    it('cancels all in flight batch requests when the signal is aborted', async () => {
      fetchMock.mockImplementation(pendingUntilAborted);
      const resourceIds = Array.from(
        { length: AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH + 1 },
        (_, i) => `/resource/${i}`,
      );
      const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});
      const controller = new AbortController();

      const promise = client.metricsBatchQuery({ ...baseRequestOptions, resourceIds }, controller.signal);
      const assertion = expect(promise).rejects.toThrow('metricsBatchQuery all requests failed!');
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      controller.abort();

      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(2);
      for (const [, init] of fetchMock.mock.calls as Array<[string, RequestInit]>) {
        expect(init.signal?.aborted).toBe(true);
      }
    });

    it('does not complete a request when the signal is already aborted', async () => {
      fetchMock.mockImplementation(pendingUntilAborted);
      const client = AzureRegionalMetricsDatasource.createClient({ directUrl: 'http://direct.example' }, {});
      const controller = new AbortController();
      controller.abort();

      await expect(client.metricsBatchQuery(baseRequestOptions, controller.signal)).rejects.toThrow(
        'metricsBatchQuery all requests failed!',
      );
    });
  });
});

describe('AzureRegionalMetricsDatasource.createInitialOptions', () => {
  it('returns a blank directUrl', () => {
    expect(AzureRegionalMetricsDatasource.createInitialOptions!()).toEqual({ directUrl: '' });
  });
});
