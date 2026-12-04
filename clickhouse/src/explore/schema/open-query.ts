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

import type { QueryDefinition, QueryPluginType } from '@perses-dev/spec';

import type { ClickHouseDatasourceSelectValue } from '../../model/click-house-selectors';
import type { ColumnInfo } from '../../model/schema';
import { detectSignal, detectTimeColumn } from '../../model/schema';
import { DEFAULT_TRACE_TABLE } from '../../queries/click-house-trace-query/click-house-trace-query-types';
import { buildQuery } from '../../query-builder/build-query';
import { createBuilder } from '../../query-builder/presets';
import type { QueryBuilderKind } from '../../query-builder/query-builder-types';
import type { ClickHouseExplorerQueryParams } from '../links';
import { TRACE_QUERY_KIND } from '../links';

/** The tabs of the explorer running queries. */
export type QueryTab = 'graph' | 'table' | 'logs' | 'traces' | 'profiles';

interface TabQuery {
  builderKind: QueryBuilderKind;
  queryType: QueryPluginType;
  plugin: string;
  /** Where the explorer keeps the queries of the tab. */
  field: 'queries' | 'logQueries' | 'traceQueries' | 'profileQueries';
}

const TAB_QUERIES: Record<QueryTab, TabQuery> = {
  graph: {
    builderKind: 'time-series',
    queryType: 'TimeSeriesQuery',
    plugin: 'ClickHouseTimeSeriesQuery',
    field: 'queries',
  },
  table: {
    builderKind: 'time-series',
    queryType: 'TimeSeriesQuery',
    plugin: 'ClickHouseTimeSeriesQuery',
    field: 'queries',
  },
  logs: { builderKind: 'logs', queryType: 'LogQuery', plugin: 'ClickHouseLogQuery', field: 'logQueries' },
  traces: { builderKind: 'traces', queryType: 'TraceQuery', plugin: TRACE_QUERY_KIND, field: 'traceQueries' },
  profiles: {
    builderKind: 'profiles',
    queryType: 'ProfileQuery',
    plugin: 'ClickHouseProfileQuery',
    field: 'profileQueries',
  },
};

/**
 * queryTabs lists the tabs a table can be queried in. Any table with a time column can be graphed and read as logs,
 * row by row. Traces and profiles need the columns of the OpenTelemetry tables.
 */
export function queryTabs(columns: ColumnInfo[]): QueryTab[] {
  const signal = detectSignal(columns);
  const hasTime = detectTimeColumn(columns) !== undefined;
  const tabs: QueryTab[] = [];
  if (signal === 'traces') tabs.push('traces');
  if (signal === 'profiles') tabs.push('profiles');
  if (hasTime) tabs.push('logs', 'graph');
  tabs.push('table');
  return tabs;
}

/**
 * openTableQuery returns the state of the explorer querying a table in one of its tabs. The query is the one the
 * query builder starts with for the table: it can be refined with the builder, or edited as SQL.
 */
export function openTableQuery(
  data: ClickHouseExplorerQueryParams,
  tab: QueryTab,
  table: string,
  columns: ColumnInfo[],
  datasource: ClickHouseDatasourceSelectValue | undefined,
): ClickHouseExplorerQueryParams {
  const { builderKind, queryType, plugin, field } = TAB_QUERIES[tab];
  const builder = createBuilder(builderKind, table, columns, tab === 'table' ? { format: 'table' } : {});
  const query: QueryDefinition = {
    kind: queryType,
    spec: {
      plugin: {
        kind: plugin,
        spec: {
          ...(datasource !== undefined && { datasource }),
          query: buildQuery(builderKind, builder),
          builder,
          // The traces found are read from the table they are searched in.
          ...(tab === 'traces' && table !== DEFAULT_TRACE_TABLE && { table }),
        },
      },
    },
  };
  return { ...data, tab, [field]: [query], ...(tab === 'traces' && { spanId: undefined }) };
}
