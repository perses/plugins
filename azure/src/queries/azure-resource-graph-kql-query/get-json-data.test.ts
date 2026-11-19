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

import type { JsonQueryContext } from '@perses-dev/plugin-system';
import type { Mock } from 'vitest';

import type { AzureResourceGraphKqlQuerySpec } from './azure-resource-graph-kql-query-types';
import { DATASOURCE_KIND, DEFAULT_DATASOURCE } from './constants';
import { getJsonData } from './get-json-data';

const resourceGraphQuery: Mock = vi.fn();
const getDatasourceClient: Mock = vi.fn(async () => ({
  options: { datasourceUrl: 'http://direct.example' },
  resourceGraphQuery,
}));

function createStubContext(): JsonQueryContext {
  return {
    variableState: {},
    datasourceStore: {
      getDatasource: vi.fn(),
      getDatasourceClient,
      listDatasourceSelectItems: vi.fn(async () => []),
      getLocalDatasources: vi.fn(),
      setLocalDatasources: vi.fn(),
      getSavedDatasources: vi.fn(),
      setSavedDatasources: vi.fn(),
    },
  };
}

const baseSpec: AzureResourceGraphKqlQuerySpec = {
  kqlQuery: 'Resources | project id, name',
};

describe('getJsonData', () => {
  beforeEach(() => {
    resourceGraphQuery.mockReset();
    resourceGraphQuery.mockResolvedValue({ data: [] });
    getDatasourceClient.mockClear();
  });

  it('returns an error notice when the KQL query is empty', async () => {
    const ctx = createStubContext();
    const result = await getJsonData({ ...baseSpec, kqlQuery: '' }, ctx);
    expect(result.metadata?.notices).toEqual([{ type: 'error', message: 'KQL query is required' }]);
  });

  it('uses the default datasource selector when none is specified', async () => {
    await getJsonData(baseSpec, createStubContext());
    expect(getDatasourceClient).toHaveBeenCalledWith(DEFAULT_DATASOURCE);
  });

  it('uses the datasource selector provided in the spec', async () => {
    await getJsonData({ ...baseSpec, datasource: { kind: DATASOURCE_KIND, name: 'datasource' } }, createStubContext());
    expect(getDatasourceClient).toHaveBeenCalledWith({ kind: DATASOURCE_KIND, name: 'datasource' });
  });

  it('resolves a datasource variable to a datasource selector', async () => {
    const ctx = createStubContext();
    ctx.variableState = { ds: { value: 'datasource', loading: false } };
    vi.mocked(ctx.datasourceStore.listDatasourceSelectItems).mockResolvedValueOnce([
      {
        group: 'group',
        editLink: '',
        items: [{ name: 'datasource', selector: { kind: DATASOURCE_KIND, name: 'datasource' } }],
      },
    ]);
    await getJsonData({ ...baseSpec, datasource: '$ds' }, ctx);
    expect(getDatasourceClient).toHaveBeenCalledWith({ kind: DATASOURCE_KIND, name: 'datasource' });
  });

  it('replaces variables in the kqlQuery', async () => {
    const ctx = createStubContext();
    ctx.variableState = { type: { value: 'microsoft.compute/virtualmachines', loading: false } };

    await getJsonData({ ...baseSpec, kqlQuery: "Resources | where type == '$type'" }, ctx);

    const [request] = resourceGraphQuery.mock.calls[0] as [{ kqlQuery: string }];
    expect(request.kqlQuery).toBe("Resources | where type == 'microsoft.compute/virtualmachines'");
  });

  it('flattens and trims comma-separated or newline-separated subscriptions and management groups, replacing variables', async () => {
    const ctx = createStubContext();
    ctx.variableState = {
      sub: {
        value: ['00000000-0000-0000-0000-000000000002', ' 00000000-0000-0000-0000-000000000003 '],
        loading: false,
      },
      mg: { value: ['mg-2', ' mg-3 '], loading: false },
    };

    await getJsonData(
      {
        ...baseSpec,
        subscriptions: [
          ' 00000000-0000-0000-0000-000000000001 ',
          '${sub:csv}',
          '00000000-0000-0000-0000-000000000004',
          '00000000-0000-0000-0000-000000000005\n00000000-0000-0000-0000-000000000006',
        ],
        managementGroups: [' mg-1 ', ' ${mg:csv} ', 'mg-4', 'mg-5\nmg-6'],
      },
      ctx,
    );

    const [request] = resourceGraphQuery.mock.calls[0] as [{ subscriptions: string[]; managementGroups: string[] }];
    expect(request.subscriptions).toEqual([
      '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000003',
      '00000000-0000-0000-0000-000000000004',
      '00000000-0000-0000-0000-000000000005',
      '00000000-0000-0000-0000-000000000006',
    ]);
    expect(request.managementGroups).toEqual(['mg-1', 'mg-2', 'mg-3', 'mg-4', 'mg-5', 'mg-6']);
  });

  it('defaults subscriptions and managementGroups to undefined when not specified', async () => {
    await getJsonData(baseSpec, createStubContext());
    const [request] = resourceGraphQuery.mock.calls[0] as [{ subscriptions: string[]; managementGroups: string[] }];
    expect(request.subscriptions).toBeUndefined();
    expect(request.managementGroups).toBeUndefined();
  });

  it('converts empty subscriptions and managementGroups lists (pre-variable replacement) to undefined', async () => {
    const result = await getJsonData({ ...baseSpec, subscriptions: [], managementGroups: [] }, createStubContext());
    const [request] = resourceGraphQuery.mock.calls[0] as [{ subscriptions?: string[]; managementGroups?: string[] }];
    expect(request.subscriptions).toBeUndefined();
    expect(request.managementGroups).toBeUndefined();
    expect(result.metadata?.notices).toBeUndefined();
  });

  it('returns the data from the datasource response', async () => {
    resourceGraphQuery.mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }] });
    const result = await getJsonData(baseSpec, createStubContext());
    expect(result.data).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('surfaces warnings from the datasource response as a notice', async () => {
    resourceGraphQuery.mockResolvedValue({ data: [], warnings: ['truncated', 'failed'] });
    const result = await getJsonData(baseSpec, createStubContext());
    expect(result.metadata?.notices).toEqual([
      { type: 'warning', message: 'truncated' },
      { type: 'warning', message: 'failed' },
    ]);
  });

  it('does not include notices when there is no warning', async () => {
    resourceGraphQuery.mockResolvedValue({ data: [] });
    const result = await getJsonData(baseSpec, createStubContext());
    expect(result.metadata?.notices).toBeUndefined();
  });

  it('returns an error notice when the KQL query is empty after variable replacement', async () => {
    const ctx = createStubContext();
    ctx.variableState = {
      emptyVar: { value: '', loading: false },
    };
    const result = await getJsonData({ ...baseSpec, kqlQuery: '${emptyVar}' }, ctx);
    expect(result.metadata?.notices).toEqual([{ type: 'error', message: 'KQL query is required (empty variable?)' }]);
    expect(resourceGraphQuery).not.toHaveBeenCalled();
  });

  it('returns an error notice when the subscriptions variable is empty after replacement', async () => {
    const ctx = createStubContext();
    ctx.variableState = { emptySub: { value: '', loading: false } };
    const result = await getJsonData({ ...baseSpec, subscriptions: ['${emptySub}'] }, ctx);
    expect(result.metadata?.notices).toEqual([
      {
        type: 'error',
        message: 'When provided, Subscriptions must contain at least one subscription (empty variable?)',
      },
    ]);
    expect(resourceGraphQuery).not.toHaveBeenCalled();
  });

  it('returns an error notice when the management groups variable is empty after replacement', async () => {
    const ctx = createStubContext();
    ctx.variableState = { emptyMg: { value: '', loading: false } };
    const result = await getJsonData({ ...baseSpec, managementGroups: ['${emptyMg}'] }, ctx);
    expect(result.metadata?.notices).toEqual([
      {
        type: 'error',
        message: 'When provided, Management Groups must contain at least one management group (empty variable?)',
      },
    ]);
    expect(resourceGraphQuery).not.toHaveBeenCalled();
  });

  it('drops empty entries but keeps the rest when a variable is empty alongside other values', async () => {
    const ctx = createStubContext();
    ctx.variableState = { emptySub: { value: '', loading: false } };

    await getJsonData({ ...baseSpec, subscriptions: ['${emptySub}', 'sub-1', 'sub-2,,sub-3'] }, ctx);

    const [request] = resourceGraphQuery.mock.calls[0] as [{ subscriptions: string[] }];
    expect(request.subscriptions).toEqual(['sub-1', 'sub-2', 'sub-3']);
  });

  it('forwards the replaced query, subscriptions, and management groups together', async () => {
    const ctx = createStubContext();
    ctx.variableState = { name: { value: 'vm-1', loading: false } };

    await getJsonData(
      { kqlQuery: "Resources | where name == '$name'", subscriptions: ['sub-1'], managementGroups: ['mg-1'] },
      ctx,
    );

    expect(resourceGraphQuery).toHaveBeenCalledWith(
      {
        kqlQuery: "Resources | where name == 'vm-1'",
        subscriptions: ['sub-1'],
        managementGroups: ['mg-1'],
      },
      expect.toBeOneOf([undefined, expect.any(AbortSignal)]),
    );
  });

  it('passes the abort signal to the datasource client', async () => {
    const controller = new AbortController();
    await getJsonData(baseSpec, createStubContext(), controller.signal);
    expect(resourceGraphQuery).toHaveBeenCalledWith(expect.anything(), controller.signal);
  });

  it('rejects when the signal is aborted while the datasource request is in flight', async () => {
    const controller = new AbortController();
    resourceGraphQuery.mockImplementation(
      (_request: unknown, signal?: AbortSignal) =>
        new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason))),
    );

    const promise = getJsonData(baseSpec, createStubContext(), controller.signal);
    const reason = new Error('cancelled');
    const assertion = expect(promise).rejects.toBe(reason);
    await vi.waitFor(() => expect(resourceGraphQuery).toHaveBeenCalled());
    controller.abort(reason);

    await assertion;
  });

  it('propagates errors thrown by the datasource client', async () => {
    resourceGraphQuery.mockRejectedValue(new Error('error'));
    await expect(getJsonData(baseSpec, createStubContext())).rejects.toThrow('error');
  });
});
