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

import { Box, Button, Dialog, DialogContent, DialogTitle, IconButton, Stack } from '@mui/material';
import { formatWithTimeZone, useSnackbar, useTimeZone } from '@perses-dev/components';
import { Panel } from '@perses-dev/dashboards';
import { useExplorerManagerContext } from '@perses-dev/explore';
import type { ActionOptions } from '@perses-dev/plugin-system';
import { DataQueriesProvider, useDataQueries, useEvent } from '@perses-dev/plugin-system';
import type { LogEntry, QueryDefinition } from '@perses-dev/spec';
import { useQueryClient } from '@tanstack/react-query';
import ChevronDoubleLeftIcon from 'mdi-material-ui/ChevronDoubleLeft';
import ChevronDoubleRightIcon from 'mdi-material-ui/ChevronDoubleRight';
import CloseIcon from 'mdi-material-ui/Close';
import type { ReactElement } from 'react';
import { useEffect, useMemo, useState } from 'react';

import type { LogPattern } from '../../insights/log-patterns';
import { patternRegex } from '../../insights/log-patterns';
import { LogInsights } from '../../insights/LogInsights';
import type { ColumnInfo } from '../../model/schema';
import { columnExpression, parseTableName } from '../../model/schema';
import type { ClickHouseTelemetry } from '../../model/telemetry';
import { telemetryOf } from '../../model/telemetry';
import { columnsQueryOptions, useSchemaSource } from '../../model/use-schema';
import type { ClickHouseLogQuerySpec } from '../../queries/click-house-log-query/click-house-log-query-types';
import type { QueryBuilderFilter } from '../../query-builder/query-builder-types';
import type { ClickHouseExplorerQueryParams } from '../links';
import { withSpec } from '../query-filters';
import {
  bodyExpression,
  builderOf,
  CONTEXT_WINDOW_MS,
  contextQuery,
  fieldExpression,
  logSource,
  readEventEntry,
  SHOW_CONTEXT_EVENT,
  traceIdOf,
  traceQuery,
  VIEW_TRACE_EVENT,
  withLogFilter,
} from './log-actions';

const PANEL_OPTIONS = { hideHeader: true };
const INSIGHTS_WIDTH = 380;
// Whether the fields and the patterns are shown, remembered by the browser.
const INSIGHTS_SHOWN_KEY = 'perses-clickhouse-explorer-log-insights';

function readInsightsShown(): boolean {
  try {
    return localStorage.getItem(INSIGHTS_SHOWN_KEY) !== 'false';
  } catch {
    return true;
  }
}

function saveInsightsShown(shown: boolean): void {
  try {
    localStorage.setItem(INSIGHTS_SHOWN_KEY, String(shown));
  } catch {
    // The choice is only kept for this page.
  }
}
const CONTEXT_HEIGHT = 600;
const NO_COLUMNS: ColumnInfo[] = [];

// Each log of the table offers its context and its trace: the table sends events the explorer listens to.
const ROW_ACTIONS: ActionOptions = {
  enabled: true,
  displayWithItem: true,
  actionsList: [
    {
      type: 'event',
      name: 'Show the logs around this one',
      eventName: SHOW_CONTEXT_EVENT,
      icon: 'info',
      enabled: true,
      batchMode: 'individual',
    },
    {
      type: 'event',
      name: 'View the trace of this log',
      eventName: VIEW_TRACE_EVENT,
      icon: 'link',
      enabled: true,
      batchMode: 'individual',
    },
  ],
};
const LOGS_TABLE_SPEC = { actions: ROW_ACTIONS };

// A query written by hand is counted from its result, whose columns are named like the labels, except the keys of its
// maps.
function resultColumn(field: string): string | undefined {
  return field.includes('.') ? undefined : columnExpression(field);
}

function specOf(query: QueryDefinition | undefined): Partial<ClickHouseLogQuerySpec> {
  return (query?.spec.plugin.spec ?? {}) as Partial<ClickHouseLogQuerySpec>;
}

// The logs of a result. Log query plugins return their logs under `logs`, as the logs table reads them, whatever the
// type of the result says.
function entriesOf(data: unknown): LogEntry[] {
  const result = data as { logs?: { entries?: LogEntry[] }; entries?: LogEntry[] } | undefined;
  return result?.logs?.entries ?? result?.entries ?? [];
}

/** ResultInsights summarizes the logs the queries of the tab returned. */
function ResultInsights(props: {
  height: number;
  onFieldFilter: (field: string, value: string, include: boolean) => void;
  onPatternFilter: (pattern: LogPattern, include: boolean) => void;
  onGroupBy: (field: string) => void;
}): ReactElement {
  const { queryResults } = useDataQueries('LogQuery');
  const entries = useMemo(() => queryResults.flatMap((result) => entriesOf(result.data)), [queryResults]);
  return <LogInsights entries={entries} {...props} />;
}

interface LogContextProps {
  entry: LogEntry | undefined;
  onClose: () => void;
  query: QueryDefinition | undefined;
  telemetry: ClickHouseTelemetry;
}

/** LogContext shows the logs written around a log, by the same service. */
function LogContext({ entry, onClose, query, telemetry }: LogContextProps): ReactElement | null {
  const { timeZone } = useTimeZone();
  if (entry === undefined) return null;
  const spec = specOf(query);
  const contextDefinition: QueryDefinition = {
    kind: 'LogQuery',
    spec: {
      plugin: {
        kind: 'ClickHouseLogQuery',
        spec: {
          ...(spec.datasource !== undefined && { datasource: spec.datasource }),
          query: contextQuery(entry, logSource(spec, telemetry), telemetry),
        },
      },
    },
  };
  const service = entry.labels[telemetry.logs.serviceColumn];
  const time = formatWithTimeZone(new Date(entry.timestamp * 1000), 'yyyy-MM-dd HH:mm:ss.SSS', timeZone);
  return (
    <Dialog open onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        Logs {CONTEXT_WINDOW_MS / 1000} s around {time}
        {service ? ` written by ${service}` : ''}
        <IconButton aria-label="Close" onClick={onClose} sx={{ position: 'absolute', right: 8, top: 8 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Box height={CONTEXT_HEIGHT}>
          <DataQueriesProvider definitions={[contextDefinition]}>
            <Panel
              panelOptions={PANEL_OPTIONS}
              definition={{
                kind: 'Panel',
                spec: { queries: [contextDefinition], display: { name: '' }, plugin: { kind: 'LogsTable', spec: {} } },
              }}
            />
          </DataQueriesProvider>
        </Box>
      </DialogContent>
    </Dialog>
  );
}

export interface LogsResultsProps {
  queries: QueryDefinition[];
  height: number;
}

/**
 * LogsResults lists the logs of the queries of the tab beside their fields and patterns. A value or a pattern is
 * kept or left out by adding a filter to the queries, a field splits the volume of the logs, and each log shows the
 * logs around it or its trace.
 */
export function LogsResults({ queries, height }: LogsResultsProps): ReactElement {
  const { data, setData } = useExplorerManagerContext<ClickHouseExplorerQueryParams>();
  const queryClient = useQueryClient();
  const { warningSnackbar, infoSnackbar } = useSnackbar();
  const firstSpec = specOf(queries[0]);
  const source = useSchemaSource(firstSpec.datasource);
  const telemetry = telemetryOf(source.client);
  const [contextEntry, setContextEntry] = useState<LogEntry>();
  const [isInsightsShown, setInsightsShown] = useState(readInsightsShown);
  const toggleInsights = (): void => {
    saveInsightsShown(!isInsightsShown);
    setInsightsShown(!isInsightsShown);
  };

  // The columns of the table a log query reads: the labels of its logs are named after them.
  const columnsOf = async (spec: Partial<ClickHouseLogQuerySpec>): Promise<ColumnInfo[]> => {
    const ref = parseTableName(builderOf(spec)?.table);
    if (ref === undefined) return NO_COLUMNS;
    return queryClient.fetchQuery(columnsQueryOptions(source, ref)).catch(() => NO_COLUMNS);
  };

  // Adds a filter to each log query the builder can write.
  const applyFilter = useEvent(async (filterFor: (columns: ColumnInfo[]) => QueryBuilderFilter | undefined) => {
    const filtered = await Promise.all(
      queries.map(async (query) => {
        const spec = specOf(query) as ClickHouseLogQuerySpec;
        const filter = filterFor(await columnsOf(spec));
        return filter && withLogFilter(spec, filter);
      }),
    );
    const next = queries.map((query, index): QueryDefinition => {
      const spec = filtered[index];
      return spec ? withSpec(query, spec) : query;
    });
    if (filtered.every((spec) => spec === undefined)) {
      warningSnackbar('This filter can not be added to the queries: the builder can not write them. Add it in SQL.');
      return;
    }
    setData({ ...data, logQueries: next });
  });

  const handleFieldFilter = (field: string, value: string, include: boolean): void => {
    void applyFilter((columns) => {
      const column = fieldExpression(field, columns);
      return column === undefined ? undefined : { column, operator: include ? '=' : '!=', value };
    });
  };

  const handlePatternFilter = (pattern: LogPattern, include: boolean): void => {
    void applyFilter((columns) => {
      const column = bodyExpression(columns, telemetry);
      return column === undefined
        ? undefined
        : { column, operator: include ? 'matches' : 'not matches', value: patternRegex(pattern.pattern) };
    });
  };

  const handleGroupBy = useEvent(async (field: string) => {
    const expression = builderOf(firstSpec) ? fieldExpression(field, await columnsOf(firstSpec)) : resultColumn(field);
    if (expression === undefined) {
      warningSnackbar(`The volume can not be split by ${field}.`);
      return;
    }
    setData({ ...data, logVolumeBy: expression });
  });

  const handleViewTrace = useEvent((entry: LogEntry | undefined) => {
    const traceId = entry && traceIdOf(entry, telemetry);
    if (!entry || !traceId) {
      infoSnackbar('This log was not written in a trace.');
      return;
    }
    setData({
      ...data,
      tab: 'traces',
      traceQueries: [traceQuery(traceId, telemetry, firstSpec.datasource)],
      spanId: entry.labels.SpanId || entry.labels.span_id || undefined,
    });
  });

  useEffect(() => {
    const showContext = (event: Event): void => setContextEntry(readEventEntry(event));
    const viewTrace = (event: Event): void => handleViewTrace(readEventEntry(event));
    window.addEventListener(SHOW_CONTEXT_EVENT, showContext);
    window.addEventListener(VIEW_TRACE_EVENT, viewTrace);
    return (): void => {
      window.removeEventListener(SHOW_CONTEXT_EVENT, showContext);
      window.removeEventListener(VIEW_TRACE_EVENT, viewTrace);
    };
  }, [handleViewTrace]);

  return (
    <>
      <Button
        size="small"
        onClick={toggleInsights}
        endIcon={isInsightsShown ? <ChevronDoubleRightIcon /> : <ChevronDoubleLeftIcon />}
        sx={{ alignSelf: 'flex-end', textTransform: 'none' }}
      >
        {isInsightsShown ? 'Hide fields and patterns' : 'Show fields and patterns'}
      </Button>
      <DataQueriesProvider definitions={queries}>
        <Stack direction="row" gap={2} height={height}>
          <Box flex={1} minWidth={0}>
            <Panel
              panelOptions={PANEL_OPTIONS}
              definition={{
                kind: 'Panel',
                spec: { queries, display: { name: '' }, plugin: { kind: 'LogsTable', spec: LOGS_TABLE_SPEC } },
              }}
            />
          </Box>
          {isInsightsShown ? (
            <Box width={INSIGHTS_WIDTH} flexShrink={0}>
              <ResultInsights
                height={height}
                onFieldFilter={handleFieldFilter}
                onPatternFilter={handlePatternFilter}
                onGroupBy={(field) => void handleGroupBy(field)}
              />
            </Box>
          ) : null}
        </Stack>
      </DataQueriesProvider>
      <LogContext
        entry={contextEntry}
        onClose={() => setContextEntry(undefined)}
        query={queries[0]}
        telemetry={telemetry}
      />
    </>
  );
}
