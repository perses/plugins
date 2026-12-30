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
  AzureResourceGraphApiErrorResponseBody,
  AzureResourceGraphApiSuccessResponseBody,
  ResourceGraphQueryRequestParameters,
} from './azure-resource-manager-datasource-types';
import { AzureResourceManagerDatasource } from './AzureResourceManagerDatasource';
import { AZURE_RESOURCE_GRAPH_MAX_REQUESTS_PER_QUERY_DEFAULT } from './constants';

const fetchMock = vi.spyOn(globalThis, 'fetch');

function mockOkResponse(response: AzureResourceGraphApiSuccessResponseBody, status = 200): Response {
  return new Response(JSON.stringify(response), {
    status,
    statusText: STATUS_CODES[status],
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockErrorResponse(response?: AzureResourceGraphApiErrorResponseBody, status = 400): Response {
  return new Response(JSON.stringify(response), {
    status,
    statusText: STATUS_CODES[status],
    headers: { 'Content-Type': 'application/json' },
  });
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

function buildMaxTruncationWarning(returned: number, total: number): string {
  return `Query result truncated due to datasource max requests per query limit (returned ${returned} of ${total} records)`;
}

function buildAzureTruncationWarning(returned: number, total: number): string {
  return `Query result truncated by Azure (returned ${returned} of ${total} records)`;
}

const baseParams: ResourceGraphQueryRequestParameters = {
  kqlQuery: 'Resources | project id, name',
};

describe('AzureResourceManagerDatasource.createClient', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  afterAll(() => {
    fetchMock.mockRestore();
  });

  it('throws when no directUrl or proxyUrl is available', () => {
    expect(() => AzureResourceManagerDatasource.createClient({}, {})).toThrow(
      'No URL specified for AzureResourceManagerDatasource client. You can use directUrl in the spec to configure it.',
    );
  });

  it('falls back to proxyUrl when directUrl is not specified', async () => {
    fetchMock.mockResolvedValue(mockOkResponse({ count: 0, data: [], resultTruncated: 'false', totalRecords: 0 }));
    const client = AzureResourceManagerDatasource.createClient({}, { proxyUrl: 'http://proxy:8080' });

    await client.resourceGraphQuery(baseParams);

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url.startsWith('http://proxy:8080/providers/Microsoft.ResourceGraph/resources?')).toBe(true);
  });

  it('prefers directUrl over proxyUrl', async () => {
    fetchMock.mockResolvedValue(mockOkResponse({ count: 0, data: [], resultTruncated: 'false', totalRecords: 0 }));
    const client = AzureResourceManagerDatasource.createClient(
      { directUrl: 'http://direct.example' },
      { proxyUrl: 'http://proxy:8080' },
    );

    await client.resourceGraphQuery(baseParams);

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url.startsWith('http://direct.example/providers/Microsoft.ResourceGraph/resources?')).toBe(true);
  });

  it.each([
    [
      'subscriptions',
      { subscriptions: ['00000000-0000-0000-0000-000000000000'] },
      { subscriptions: ['00000000-0000-0000-0000-000000000000'] },
    ],
    ['management groups', { managementGroups: ['mg-1'] }, { managementGroups: ['mg-1'] }],
    [
      'subscriptions only when both are given',
      { subscriptions: ['00000000-0000-0000-0000-000000000000'], managementGroups: ['mg-1'] },
      { subscriptions: ['00000000-0000-0000-0000-000000000000'] },
    ],
  ])('sends the kql query and %s in the body with no $skipToken', async (_name, scope, expectedScope) => {
    fetchMock.mockResolvedValue(mockOkResponse({ count: 0, data: [], resultTruncated: 'false', totalRecords: 0 }));
    const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    await client.resourceGraphQuery({ kqlQuery: 'Resources', ...scope });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ query: 'Resources', ...expectedScope });
  });

  it('follows $skipToken pagination and combines the data from each page in order', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockOkResponse({
          $skipToken: 'token-1',
          count: 1,
          data: [{ id: 'a', value: 1 }],
          resultTruncated: 'false',
          totalRecords: 3,
        }),
      )
      .mockResolvedValueOnce(
        mockOkResponse({
          count: 2,
          data: [
            { id: 'b', value: 2 },
            { id: 'c', value: 3 },
          ],
          resultTruncated: 'false',
          totalRecords: 3,
        }),
      );
    const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.resourceGraphQuery(baseParams);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse((fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string);
    expect(secondBody.options).toEqual({ $skipToken: 'token-1' });
    expect(result.data).toEqual([
      { id: 'a', value: 1 },
      { id: 'b', value: 2 },
      { id: 'c', value: 3 },
    ]);
    expect(result.warnings).toBeUndefined();
  });

  it('warns when results are truncated by the default maxRequestsPerQuery', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        mockOkResponse({
          $skipToken: 'next-token',
          count: 1,
          data: [{ id: 'a' }],
          resultTruncated: 'false',
          totalRecords: 100,
        }),
      ),
    );
    const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.resourceGraphQuery(baseParams);

    expect(fetchMock).toHaveBeenCalledTimes(AZURE_RESOURCE_GRAPH_MAX_REQUESTS_PER_QUERY_DEFAULT);
    expect(result.warnings).toEqual([
      buildMaxTruncationWarning(AZURE_RESOURCE_GRAPH_MAX_REQUESTS_PER_QUERY_DEFAULT, 100),
    ]);
  });

  it('respects a custom maxRequestsPerQuery', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        mockOkResponse({
          $skipToken: 'next-token',
          count: 1,
          data: [{ id: 'a' }],
          resultTruncated: 'false',
          totalRecords: 100,
        }),
      ),
    );
    const client = AzureResourceManagerDatasource.createClient(
      { directUrl: 'http://direct.example', maxRequestsPerQuery: 2 },
      {},
    );

    const result = await client.resourceGraphQuery(baseParams);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.warnings).toEqual([buildMaxTruncationWarning(2, 100)]);
  });

  it('does not warn when the final page is fetched exactly within maxRequestsPerQuery', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockOkResponse({
          $skipToken: 'token-1',
          count: 1,
          data: [{ id: 'a' }],
          resultTruncated: 'false',
          totalRecords: 2,
        }),
      )
      .mockResolvedValueOnce(
        mockOkResponse({ count: 1, data: [{ id: 'b' }], resultTruncated: 'false', totalRecords: 2 }),
      );
    const client = AzureResourceManagerDatasource.createClient(
      { directUrl: 'http://direct.example', maxRequestsPerQuery: 2 },
      {},
    );

    const result = await client.resourceGraphQuery(baseParams);

    expect(result.warnings).toBeUndefined();
  });

  it('warns when results are truncated by Azure and keeps the data from all pages', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockOkResponse({
          $skipToken: 'token-1',
          count: 1,
          data: [{ id: 'a' }],
          resultTruncated: 'false',
          totalRecords: 3,
        }),
      )
      .mockResolvedValueOnce(
        mockOkResponse({ count: 1, data: [{ id: 'b' }], resultTruncated: 'true', totalRecords: 3 }),
      );
    const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.resourceGraphQuery(baseParams);

    expect(result.data).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(result.warnings).toEqual([buildAzureTruncationWarning(2, 3)]);
  });

  it('keeps earlier warnings and adds a warning derived from the error when a later page fails', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockOkResponse({
          // According to the API spec, it should not be possible for there to be more pages if resultTruncated is 'true'.
          // However, it is worthwhile to test that warnings are returned alongside errors when there are multiple pages.
          $skipToken: 'token-1',
          count: 1,
          data: [{ id: 'a' }],
          resultTruncated: 'true',
          totalRecords: 3,
        }),
      )
      .mockResolvedValueOnce(
        mockErrorResponse({ error: { code: 'Throttled', message: 'Too many requests', details: [] } }, 429),
      );
    const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    const result = await client.resourceGraphQuery(baseParams);

    expect(result.data).toEqual([{ id: 'a' }]);
    expect(result.warnings).toEqual([
      buildAzureTruncationWarning(1, 3),
      'Failed on page 2: Azure resource graph request failed with status 429: Throttled - Too many requests',
    ]);
  });

  it('throws an error including the Azure error code and message on failure', async () => {
    fetchMock.mockResolvedValue(
      mockErrorResponse({ error: { code: 'BadRequest', message: 'Invalid KQL query', details: [] } }),
    );
    const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    await expect(client.resourceGraphQuery(baseParams)).rejects.toThrow(
      'Azure resource graph request failed with status 400: BadRequest - Invalid KQL query',
    );
  });

  it('throws a generic error when the error response body cannot be parsed', async () => {
    fetchMock.mockResolvedValue(mockErrorResponse(undefined, 500));
    const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});

    await expect(client.resourceGraphQuery(baseParams)).rejects.toThrow(
      'Azure resource graph request failed with status 500',
    );
  });

  it("ignores the custom fetch provided via options and uses the plugin's preferred fetch implementation", async () => {
    // The default fetch implementation in Perses which is provided through this option does not know how to
    // parse the error responses from Azure correctly and thus should not be used.
    const customFetch = vi
      .fn()
      .mockResolvedValue(mockOkResponse({ count: 0, data: [], resultTruncated: 'false', totalRecords: 0 }));
    fetchMock.mockResolvedValue(mockOkResponse({ count: 0, data: [], resultTruncated: 'false', totalRecords: 0 }));
    const client = AzureResourceManagerDatasource.createClient(
      { directUrl: 'http://direct.example' },
      { fetch: customFetch },
    );

    await client.resourceGraphQuery(baseParams);

    expect(customFetch).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalled();
  });

  describe('abort signal', () => {
    it('passes the abort signal to fetch', async () => {
      fetchMock.mockResolvedValue(mockOkResponse({ count: 0, data: [], resultTruncated: 'false', totalRecords: 0 }));
      const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});
      const controller = new AbortController();

      await client.resourceGraphQuery(baseParams, controller.signal);

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(init.signal).toBe(controller.signal);
    });

    it('cancels the in flight request when the signal is aborted', async () => {
      fetchMock.mockImplementation(pendingUntilAborted);
      const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});
      const controller = new AbortController();

      const promise = client.resourceGraphQuery(baseParams, controller.signal);
      const reason = new Error('cancelled');
      const assertion = expect(promise).rejects.toBe(reason);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      controller.abort(reason);

      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('cancels pagination when the signal is aborted while a later page is in flight', async () => {
      fetchMock
        .mockResolvedValueOnce(
          mockOkResponse({
            $skipToken: 'token-1',
            count: 1,
            data: [{ id: 'a', value: 1 }],
            resultTruncated: 'false',
            totalRecords: 2,
          }),
        )
        .mockImplementationOnce(pendingUntilAborted);
      const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});
      const controller = new AbortController();

      const promise = client.resourceGraphQuery(baseParams, controller.signal);
      const reason = new Error('cancelled');
      const assertion = expect(promise).rejects.toBe(reason);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      controller.abort(reason);

      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does not complete a request when the signal is already aborted', async () => {
      fetchMock.mockImplementation(pendingUntilAborted);
      const client = AzureResourceManagerDatasource.createClient({ directUrl: 'http://direct.example' }, {});
      const controller = new AbortController();
      const reason = new Error('cancelled');
      controller.abort(reason);

      await expect(client.resourceGraphQuery(baseParams, controller.signal)).rejects.toBe(reason);
    });
  });
});

describe('AzureResourceManagerDatasource.createInitialOptions', () => {
  it('returns a blank directUrl and the default maxRequestsPerQuery', () => {
    expect(AzureResourceManagerDatasource.createInitialOptions!()).toEqual({
      directUrl: '',
      maxRequestsPerQuery: AZURE_RESOURCE_GRAPH_MAX_REQUESTS_PER_QUERY_DEFAULT,
    });
  });
});
