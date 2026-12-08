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

import { Box, Button, Chip, Stack, Tab, Tabs, ToggleButton, ToggleButtonGroup } from '@mui/material';
import {
  ErrorAlert,
  ErrorBoundary,
  LoadingOverlay,
  NoDataOverlay,
  useSnackbar,
  useTimeZone,
} from '@perses-dev/components';
import { Panel } from '@perses-dev/dashboards';
import { useExplorerManagerContext } from '@perses-dev/explore';
import {
  DataQueriesProvider,
  MultiQueryEditor,
  useDataQueries,
  useSuggestedStepMs,
  useTimeRange,
} from '@perses-dev/plugin-system';
import type { QueryDefinition, QueryPluginType } from '@perses-dev/spec';
import { isValidTraceId } from '@perses-dev/spec';
import isEqual from 'lodash/isEqual';
import TextBoxSearchIcon from 'mdi-material-ui/TextBoxSearchOutline';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { useResizeObserver } from 'use-resize-observer';

import { QueryViewContext } from '../components/query-view';
import { telemetryOf } from '../model/telemetry';
import { useSchemaSource } from '../model/use-schema';
import type { ClickHouseLogQuerySpec } from '../queries/click-house-log-query/click-house-log-query-types';
import { createVolumeQuery } from '../queries/click-house-log-query/volume-query';
import type { ClickHouseProfileQuerySpec } from '../queries/click-house-profile-query/click-house-profile-query-types';
import type { ClickHouseTraceQuerySpec } from '../queries/click-house-trace-query/click-house-trace-query-types';
import type { ClickHouseExplorerQueryParams } from './links';
import { linkToSpan, linkToTrace, TRACE_QUERY_KIND } from './links';
import { traceLogsQuery } from './logs/log-actions';
import { LogsResults } from './logs/LogsResults';
import { withFilter, withSpec } from './query-filters';
import { QueryResultTables } from './QueryResultTable';
import { SchemaExplorer } from './schema/SchemaExplorer';
import { attributeExpression } from './traces/compare-query';
import { TraceComparison } from './traces/TraceComparison';

type ExplorerTab = 'graph' | 'table' | 'logs' | 'traces' | 'profiles' | 'schema';

const TABS: ReadonlyArray<{ value: ExplorerTab; label: string }> = [
  { value: 'graph', label: 'Graph' },
  { value: 'table', label: 'Table' },
  { value: 'logs', label: 'Logs' },
  { value: 'traces', label: 'Traces' },
  { value: 'profiles', label: 'Profiles' },
  { value: 'schema', label: 'Schema' },
];
const DEFAULT_TAB: ExplorerTab = 'graph';

const PANEL_HEIGHT = 700;
const VOLUME_PANEL_HEIGHT = 200;
const PROFILE_PANEL_HEIGHT = 980;
const NO_QUERIES: QueryDefinition[] = [];

// The explorer only runs the queries of this plugin: the other datasources have their own explorers.
const TIME_SERIES_QUERY_TYPES: QueryPluginType[] = ['TimeSeriesQuery'];
const TIME_SERIES_QUERY_PLUGINS = ['ClickHouseTimeSeriesQuery'];
const LOG_QUERY_TYPES: QueryPluginType[] = ['LogQuery'];
const LOG_QUERY_PLUGINS = ['ClickHouseLogQuery'];
const TRACE_QUERY_TYPES: QueryPluginType[] = ['TraceQuery'];
const TRACE_QUERY_PLUGINS = [TRACE_QUERY_KIND];
const PROFILE_QUERY_TYPES: QueryPluginType[] = ['ProfileQuery'];
const PROFILE_QUERY_PLUGINS = ['ClickHouseProfileQuery'];

const PANEL_OPTIONS = { hideHeader: true };
const GRAPH_SPEC = { legend: { position: 'bottom', mode: 'list' } };
const VOLUME_SPEC = {
  legend: { position: 'bottom', mode: 'list' },
  visual: { display: 'bar', stack: 'all' },
  yAxis: { label: 'Logs' },
};
const FLAME_CHART_SPEC = {
  palette: 'package-name',
  showSettings: true,
  showSeries: true,
  showTable: true,
  showFlameGraph: true,
};

function isExplorerTab(tab: string | undefined): tab is ExplorerTab {
  return TABS.some(({ value }) => value === tab);
}

interface QueryDrafts {
  /** Queries being edited. */
  drafts: QueryDefinition[];
  setDrafts: (queries: QueryDefinition[]) => void;
  /** Runs the edited queries: saves them in the state of the explorer. */
  run: () => void;
  /** Number of times the queries were run. */
  runs: number;
}

/**
 * useQueryDrafts keeps the queries of a tab while they are edited, apart from the ones that ran last, which are part
 * of the state of the explorer.
 */
function useQueryDrafts(saved: QueryDefinition[], save: (queries: QueryDefinition[]) => void): QueryDrafts {
  const [drafts, setDrafts] = useState(saved);
  const [runs, setRuns] = useState(0);
  const { refresh } = useTimeRange();

  // When the state of the explorer changes from elsewhere, e.g. a link opening a trace, show its queries.
  const [lastSaved, setLastSaved] = useState(saved);
  if (!isEqual(saved, lastSaved)) {
    setLastSaved(saved);
    setDrafts(saved);
  }

  const run = (): void => {
    setLastSaved(drafts);
    setRuns((count) => count + 1);
    save(drafts);
    // Queries are cached by their content: running unchanged queries again needs a refresh.
    if (isEqual(drafts, saved)) refresh();
  };

  return { drafts, setDrafts, run, runs };
}

function GraphPanel({ queries }: { queries: QueryDefinition[] }): ReactElement {
  const { width, ref } = useResizeObserver();
  const suggestedStepMs = useSuggestedStepMs(width);

  return (
    <Box ref={ref} height={PANEL_HEIGHT}>
      {/* The step of the queries follows the width of the graph: wait for it rather than run them twice. */}
      {width === undefined ? null : (
        <DataQueriesProvider definitions={queries} options={{ suggestedStepMs, mode: 'range' }}>
          <Panel
            panelOptions={PANEL_OPTIONS}
            definition={{
              kind: 'Panel',
              spec: { queries, display: { name: '' }, plugin: { kind: 'TimeSeriesChart', spec: GRAPH_SPEC } },
            }}
          />
        </DataQueriesProvider>
      )}
    </Box>
  );
}

function TimeSeriesExplorer({ view }: { view: 'graph' | 'table' }): ReactElement {
  const { data, setData } = useExplorerManagerContext<ClickHouseExplorerQueryParams>();
  const queries = data.queries ?? NO_QUERIES;
  const { drafts, setDrafts, run, runs } = useQueryDrafts(queries, (next) => setData({ ...data, queries: next }));

  return (
    <Stack gap={1}>
      {/* The editors explain, and write, the queries of the tab: a table is not queried like a graph. */}
      <QueryViewContext.Provider value={view}>
        <MultiQueryEditor
          queryTypes={TIME_SERIES_QUERY_TYPES}
          filteredQueryPlugins={TIME_SERIES_QUERY_PLUGINS}
          queries={drafts}
          onChange={setDrafts}
          onQueryRun={run}
        />
      </QueryViewContext.Provider>
      {view === 'table' ? (
        <QueryResultTables queries={queries} height={PANEL_HEIGHT} runs={runs} />
      ) : (
        <GraphPanel queries={queries} />
      )}
    </Stack>
  );
}

/**
 * getVolumeQueries returns the queries counting the logs of log queries over time, for the ones that have one, split
 * by the values of an expression or else by level.
 */
export function getVolumeQueries(queries: QueryDefinition[], groupBy?: string): QueryDefinition[] {
  return queries
    .map((query) => createVolumeQuery(query.spec.plugin.spec as Partial<ClickHouseLogQuerySpec>, groupBy))
    .filter((query) => query !== null);
}

function LogsExplorer(): ReactElement {
  const { data, setData } = useExplorerManagerContext<ClickHouseExplorerQueryParams>();
  const queries = data.logQueries ?? NO_QUERIES;
  const { drafts, setDrafts, run } = useQueryDrafts(queries, (next) => setData({ ...data, logQueries: next }));
  const volumeQueries = getVolumeQueries(queries, data.logVolumeBy);
  // The table of the logs has nothing to list before a query is written.
  const hasQuery = queries.some((query) =>
    (query.spec.plugin.spec as Partial<ClickHouseLogQuerySpec> | undefined)?.query?.trim(),
  );

  return (
    <Stack gap={2}>
      <MultiQueryEditor
        queryTypes={LOG_QUERY_TYPES}
        filteredQueryPlugins={LOG_QUERY_PLUGINS}
        queries={drafts}
        onChange={setDrafts}
        onQueryRun={run}
      />
      {data.logVolumeBy ? (
        <Chip
          size="small"
          label={`Volume split by ${data.logVolumeBy}`}
          onDelete={() => setData({ ...data, logVolumeBy: undefined })}
          sx={{ alignSelf: 'flex-start' }}
        />
      ) : null}
      {volumeQueries.length > 0 ? (
        <Box height={VOLUME_PANEL_HEIGHT}>
          <DataQueriesProvider definitions={volumeQueries} options={{ mode: 'range' }}>
            <Panel
              panelOptions={PANEL_OPTIONS}
              definition={{
                kind: 'Panel',
                spec: {
                  queries: volumeQueries,
                  display: { name: 'Log volume' },
                  plugin: { kind: 'TimeSeriesChart', spec: VOLUME_SPEC },
                },
              }}
            />
          </DataQueriesProvider>
        </Box>
      ) : null}
      {hasQuery ? <LogsResults queries={queries} height={PANEL_HEIGHT} /> : null}
    </Stack>
  );
}

function TraceSearchResults({ queries }: { queries: QueryDefinition[] }): ReactElement | null {
  const { timeZone } = useTimeZone();
  const { isFetching, isPending, queryResults } = useDataQueries('TraceQuery');

  if (queryResults.length === 0) {
    return null;
  }
  if (isPending || isFetching) {
    return <LoadingOverlay />;
  }
  const failed = queryResults.find((result) => result.error);
  if (failed) {
    // Displayed by the error boundary of the explorer.
    throw failed.error;
  }
  if (!queryResults.some((result) => (result.data?.searchResult ?? []).length > 0)) {
    return <NoDataOverlay resource="traces" />;
  }

  const traceLink = linkToTrace(queries[0], timeZone);
  return (
    <Stack sx={{ height: '100%' }} gap={2}>
      <Box sx={{ height: '35%', flexShrink: 0 }}>
        <Panel
          panelOptions={PANEL_OPTIONS}
          definition={{
            kind: 'Panel',
            spec: { queries, display: { name: '' }, plugin: { kind: 'ScatterChart', spec: { link: traceLink } } },
          }}
        />
      </Box>
      <Panel
        sx={{ flexGrow: 1 }}
        panelOptions={PANEL_OPTIONS}
        definition={{
          kind: 'Panel',
          spec: {
            queries,
            display: { name: '' },
            plugin: { kind: 'TraceTable', spec: { links: { trace: traceLink } } },
          },
        }}
      />
    </Stack>
  );
}

function TracePanel({ queries, spanId }: { queries: QueryDefinition[]; spanId?: string }): ReactElement {
  const { timeZone } = useTimeZone();
  const traceId = (queries[0]?.spec.plugin.spec as Partial<ClickHouseTraceQuerySpec> | undefined)?.query;

  return (
    <Panel
      panelOptions={{ showIcons: 'always' }}
      definition={{
        kind: 'Panel',
        spec: {
          queries,
          display: { name: `Trace ${traceId}` },
          plugin: {
            kind: 'TracingGanttChart',
            spec: {
              links: { trace: linkToTrace(queries[0], timeZone), span: linkToSpan(queries[0], timeZone) },
              selectedSpanId: spanId,
            },
          },
        },
      }}
    />
  );
}

function TracesExplorer(): ReactElement {
  const { data, setData } = useExplorerManagerContext<ClickHouseExplorerQueryParams>();
  const queries = data.traceQueries ?? NO_QUERIES;
  const { drafts, setDrafts, run } = useQueryDrafts(queries, (next) =>
    // The selected span belongs to the trace that was displayed.
    setData({ ...data, traceQueries: next, spanId: undefined }),
  );
  const firstSpec = (queries[0]?.spec.plugin.spec ?? {}) as Partial<ClickHouseTraceQuerySpec>;
  const firstQuery = firstSpec.query?.trim() ?? '';
  // As for the trace query: a trace ID displays the trace, anything else is a search.
  const isSingleTrace = isValidTraceId(firstQuery);
  const [view, setView] = useState<'traces' | 'compare'>('traces');
  const isComparing = view === 'compare' && !isSingleTrace && firstQuery !== '';
  const telemetry = telemetryOf(useSchemaSource(firstSpec.datasource).client);
  const { warningSnackbar } = useSnackbar();

  // Keeps the spans of a value an attribute, by adding a filter to the search.
  const handleFilter = (attribute: string, value: string): void => {
    const first = queries[0];
    const filtered =
      first &&
      withFilter(
        'traces',
        { ...firstSpec, query: firstQuery },
        { column: attributeExpression(attribute), operator: '=', value },
      );
    if (!first || !filtered) {
      warningSnackbar('This filter can not be added to the search: the builder can not write it. Add it in SQL.');
      return;
    }
    setData({ ...data, traceQueries: [withSpec(first, filtered), ...queries.slice(1)], spanId: undefined });
  };

  return (
    <Stack gap={2}>
      <MultiQueryEditor
        queryTypes={TRACE_QUERY_TYPES}
        filteredQueryPlugins={TRACE_QUERY_PLUGINS}
        queries={drafts}
        onChange={setDrafts}
        onQueryRun={run}
      />
      {isSingleTrace ? (
        <Button
          size="small"
          variant="outlined"
          startIcon={<TextBoxSearchIcon />}
          sx={{ alignSelf: 'flex-start' }}
          onClick={() =>
            setData({
              ...data,
              tab: 'logs',
              logQueries: [traceLogsQuery(firstQuery.toLowerCase(), telemetry, firstSpec.datasource)],
            })
          }
        >
          Logs of this trace
        </Button>
      ) : null}
      {!isSingleTrace && firstQuery !== '' ? (
        <ToggleButtonGroup
          exclusive
          size="small"
          color="primary"
          aria-label="Results of the search"
          value={view}
          onChange={(_event, next: 'traces' | 'compare' | null) => next && setView(next)}
          sx={{ alignSelf: 'flex-start' }}
        >
          <ToggleButton value="traces">Traces</ToggleButton>
          <ToggleButton value="compare">Compare</ToggleButton>
        </ToggleButtonGroup>
      ) : null}
      <ErrorBoundary FallbackComponent={ErrorAlert} resetKeys={[queries]}>
        {isComparing ? (
          <TraceComparison spec={firstSpec} height={PANEL_HEIGHT} onFilter={handleFilter} />
        ) : (
          <DataQueriesProvider definitions={queries}>
            <Box height={PANEL_HEIGHT}>
              {isSingleTrace ? (
                <TracePanel queries={queries} spanId={data.spanId} />
              ) : (
                <TraceSearchResults queries={queries} />
              )}
            </Box>
          </DataQueriesProvider>
        )}
      </ErrorBoundary>
    </Stack>
  );
}

function ProfilesExplorer(): ReactElement {
  const { data, setData } = useExplorerManagerContext<ClickHouseExplorerQueryParams>();
  const queries = data.profileQueries ?? NO_QUERIES;
  const { drafts, setDrafts, run } = useQueryDrafts(queries, (next) => setData({ ...data, profileQueries: next }));
  // The flame chart has nothing to draw before a query is written.
  const hasQuery = queries.some((query) =>
    (query.spec.plugin.spec as Partial<ClickHouseProfileQuerySpec> | undefined)?.query?.trim(),
  );

  return (
    <Stack gap={2}>
      <MultiQueryEditor
        queryTypes={PROFILE_QUERY_TYPES}
        filteredQueryPlugins={PROFILE_QUERY_PLUGINS}
        queries={drafts}
        onChange={setDrafts}
        onQueryRun={run}
      />
      {hasQuery ? (
        <DataQueriesProvider definitions={queries}>
          <Box height={PROFILE_PANEL_HEIGHT}>
            <Panel
              panelOptions={PANEL_OPTIONS}
              definition={{
                kind: 'Panel',
                spec: { queries, display: { name: '' }, plugin: { kind: 'FlameChart', spec: FLAME_CHART_SPEC } },
              }}
            />
          </Box>
        </DataQueriesProvider>
      ) : null}
    </Stack>
  );
}

function ExplorerTabContent({ tab }: { tab: ExplorerTab }): ReactElement {
  switch (tab) {
    case 'logs':
      return <LogsExplorer />;
    case 'traces':
      return <TracesExplorer />;
    case 'profiles':
      return <ProfilesExplorer />;
    case 'schema':
      return <SchemaExplorer />;
    default:
      // The graph and the table share their queries: switching between them keeps the editor as it is.
      return <TimeSeriesExplorer view={tab} />;
  }
}

/**
 * ClickHouseExplorer runs ad hoc ClickHouse queries: time series as a graph or a table, logs, trace searches and
 * traces, and profiles. Its schema tab browses the tables, the columns and the values a datasource holds, which the
 * queries are written from.
 */
export function ClickHouseExplorer(): ReactElement {
  const { data, setData } = useExplorerManagerContext<ClickHouseExplorerQueryParams>();
  const tab = isExplorerTab(data.tab) ? data.tab : DEFAULT_TAB;

  return (
    <Stack gap={2} sx={{ width: '100%' }}>
      <Tabs
        value={tab}
        onChange={(_event, next: ExplorerTab) => setData({ ...data, tab: next })}
        variant="scrollable"
        sx={{ borderBottom: 1, borderColor: 'divider' }}
      >
        {TABS.map(({ value, label }) => (
          <Tab key={value} value={value} label={label} />
        ))}
      </Tabs>
      <ExplorerTabContent tab={tab} />
    </Stack>
  );
}
