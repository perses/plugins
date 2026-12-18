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

import type { VariableStateMap } from '@perses-dev/components';
import type { DatasourceSelectItemGroup, GetVariableOptionsContext } from '@perses-dev/plugin-system';

import type { AlertManagerClient, GettableAlert } from '../../model';
import { DEFAULT_ALERTMANAGER } from '../../model';
import { AlertManagerDatasource } from '../alertmanager-datasource';
import { AlertManagerLabelValuesVariable } from './AlertManagerLabelValuesVariable';

const datasource = { directUrl: 'http://am.example' };

function makeAlert(labels: Record<string, string>, fingerprint: string): GettableAlert {
  return {
    labels,
    annotations: {},
    startsAt: '2024-01-01T00:00:00Z',
    endsAt: '2024-01-01T01:00:00Z',
    fingerprint,
    status: { state: 'active', silencedBy: [], inhibitedBy: [], mutedBy: [] },
    receivers: [{ name: 'default' }],
    updatedAt: '2024-01-01T00:00:00Z',
  };
}

function makeClient(alerts: GettableAlert[]): AlertManagerClient {
  const client = AlertManagerDatasource.createClient(datasource, {});
  client.getAlerts = vi.fn(async () => alerts);
  return client;
}

function createContext(
  client: AlertManagerClient,
  variables: VariableStateMap = {},
  datasourceItems: DatasourceSelectItemGroup[] = [],
): GetVariableOptionsContext {
  return {
    variables,
    timeRange: { start: new Date('2024-01-01T00:00:00Z'), end: new Date('2024-01-01T01:00:00Z') },
    datasourceStore: {
      getDatasource: vi.fn(),
      getDatasourceClient: vi.fn(() =>
        Promise.resolve(client),
      ) as GetVariableOptionsContext['datasourceStore']['getDatasourceClient'],
      listDatasourceSelectItems: vi.fn(async () => datasourceItems),
      getLocalDatasources: vi.fn(),
      setLocalDatasources: vi.fn(),
      getSavedDatasources: vi.fn(),
      setSavedDatasources: vi.fn(),
    },
  };
}

describe('AlertManagerLabelValuesVariable', () => {
  describe('createInitialOptions', () => {
    it('returns an empty labelName', () => {
      expect(AlertManagerLabelValuesVariable.createInitialOptions()).toEqual({ labelName: '' });
    });
  });

  describe('getVariableOptions', () => {
    it('extracts unique, non-empty label values sorted alphabetically', async () => {
      const client = makeClient([
        makeAlert({ alertname: 'HighCPU', severity: 'warning' }, '1'),
        makeAlert({ alertname: 'HighMemory', severity: 'critical' }, '2'),
        makeAlert({ alertname: 'DiskFull', severity: 'warning' }, '3'),
        makeAlert({ alertname: 'NodeDown', severity: 'info' }, '4'),
        makeAlert({ alertname: 'EmptySeverity', severity: '' }, '5'),
        makeAlert({ alertname: 'NoSeverity' }, '6'),
      ]);
      const ctx = createContext(client);

      const result = await AlertManagerLabelValuesVariable.getVariableOptions({ labelName: 'severity' }, ctx);

      expect(client.getAlerts).toHaveBeenCalledWith({
        filter: undefined,
        active: undefined,
        silenced: undefined,
        inhibited: undefined,
        unprocessed: undefined,
      });
      expect(ctx.datasourceStore.getDatasourceClient).toHaveBeenCalledWith(DEFAULT_ALERTMANAGER);
      expect(result.data).toEqual([
        { value: 'critical', label: 'critical' },
        { value: 'info', label: 'info' },
        { value: 'warning', label: 'warning' },
      ]);
    });

    it('returns empty options without calling Alertmanager when labelName is empty', async () => {
      const client = makeClient([makeAlert({ severity: 'critical' }, '1')]);
      const ctx = createContext(client);

      const result = await AlertManagerLabelValuesVariable.getVariableOptions({ labelName: '   ' }, ctx);

      expect(client.getAlerts).not.toHaveBeenCalled();
      expect(result.data).toEqual([]);
    });

    it('returns empty options when no alerts contain the requested label', async () => {
      const client = makeClient([makeAlert({ alertname: 'HighCPU' }, '1')]);
      const ctx = createContext(client);

      const result = await AlertManagerLabelValuesVariable.getVariableOptions({ labelName: 'namespace' }, ctx);

      expect(result.data).toEqual([]);
    });

    it('interpolates variables in filters and labelName and drops empty filters', async () => {
      const client = makeClient([
        makeAlert({ namespace: 'prod', cluster: 'eu-west' }, '1'),
        makeAlert({ namespace: 'staging', cluster: 'eu-west' }, '2'),
      ]);
      const ctx = createContext(client, {
        cluster: { value: 'eu-west', loading: false },
        target_label: { value: 'namespace', loading: false },
        empty_filter: { value: '', loading: false },
      });

      const result = await AlertManagerLabelValuesVariable.getVariableOptions(
        {
          labelName: '$target_label',
          filters: ['cluster="$cluster"', '', '  ', '$empty_filter', 'severity!="none"'],
          active: true,
          silenced: false,
          inhibited: false,
          unprocessed: false,
        },
        ctx,
      );

      expect(client.getAlerts).toHaveBeenCalledWith({
        filter: ['cluster="eu-west"', 'severity!="none"'],
        active: true,
        silenced: false,
        inhibited: false,
        unprocessed: false,
      });
      expect(result.data).toEqual([
        { value: 'prod', label: 'prod' },
        { value: 'staging', label: 'staging' },
      ]);
    });

    it('resolves explicit and variable-based datasource selectors', async () => {
      const client = makeClient([makeAlert({ severity: 'critical' }, '1')]);
      const datasourceItems: DatasourceSelectItemGroup[] = [
        {
          group: 'AlertManager',
          items: [
            {
              name: 'am-prod',
              selector: { kind: 'AlertManagerDatasource', name: 'am-prod' },
            },
          ],
        },
      ];
      const ctx = createContext(client, { am_ds: { value: 'am-prod', loading: false } }, datasourceItems);

      await AlertManagerLabelValuesVariable.getVariableOptions(
        {
          datasource: { kind: 'AlertManagerDatasource', name: 'am-prod' },
          labelName: 'severity',
        },
        ctx,
      );
      expect(ctx.datasourceStore.getDatasourceClient).toHaveBeenLastCalledWith({
        kind: 'AlertManagerDatasource',
        name: 'am-prod',
      });

      await AlertManagerLabelValuesVariable.getVariableOptions(
        {
          datasource: '$am_ds',
          labelName: 'severity',
        },
        ctx,
      );
      expect(ctx.datasourceStore.getDatasourceClient).toHaveBeenLastCalledWith({
        kind: 'AlertManagerDatasource',
        name: 'am-prod',
      });
    });

    it('propagates client.getAlerts errors', async () => {
      const client = makeClient([]);
      client.getAlerts = vi.fn(async () => {
        throw new Error('Alertmanager unavailable');
      });
      const ctx = createContext(client);

      await expect(AlertManagerLabelValuesVariable.getVariableOptions({ labelName: 'severity' }, ctx)).rejects.toThrow(
        'Alertmanager unavailable',
      );
    });
  });

  describe('dependsOn', () => {
    it('extracts deduplicated variable dependencies from filters, labelName, and datasource', () => {
      const ctx = createContext(makeClient([]));
      const deps = AlertManagerLabelValuesVariable.dependsOn?.(
        {
          datasource: '$am_ds',
          labelName: '$label',
          filters: ['cluster="$cluster"', 'namespace=~"${namespace:pipe}"', 'region="$cluster"'],
        },
        ctx,
      );

      expect(deps).toEqual({
        variables: ['am_ds', 'label', 'cluster', 'namespace'],
      });
    });

    it('returns empty variables when no variables are referenced', () => {
      const ctx = createContext(makeClient([]));
      const deps = AlertManagerLabelValuesVariable.dependsOn?.(
        {
          datasource: { kind: 'AlertManagerDatasource', name: 'am-prod' },
          labelName: 'severity',
          filters: ['alertname="HighCPU"'],
        },
        ctx,
      );

      expect(deps).toEqual({ variables: [] });
    });
  });
});
