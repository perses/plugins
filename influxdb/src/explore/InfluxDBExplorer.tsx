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

import { Box, Stack, Tab, Tabs } from '@mui/material';
import { Panel } from '@perses-dev/dashboards';
import { useExplorerManagerContext } from '@perses-dev/explore';
import { DataQueriesProvider, MultiQueryEditor, useSuggestedStepMs, useTimeRange } from '@perses-dev/plugin-system';
import type { QueryDefinition } from '@perses-dev/spec';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { useResizeObserver } from 'use-resize-observer';

import { InfluxDBExplorerTable } from './InfluxDBExplorerTable';

interface InfluxDBExplorerQueryParams {
  tab?: string;
  queries?: QueryDefinition[];
}

const PANEL_PREVIEW_HEIGHT = 700;
const FILTERED_QUERY_PLUGINS = ['InfluxDBTimeSeriesQuery'];

export interface TimeSeriesPanelProps {
  queries: QueryDefinition[];
}

/** Draws the results of the queries in one time series chart. */
function TimeSeriesPanel({ queries }: TimeSeriesPanelProps): ReactElement {
  const { width, ref: boxRef } = useResizeObserver();
  const suggestedStepMs = useSuggestedStepMs(width);

  return (
    <Box ref={boxRef} height={PANEL_PREVIEW_HEIGHT}>
      <DataQueriesProvider definitions={queries} options={{ suggestedStepMs, mode: 'range' }}>
        <Panel
          panelOptions={{ hideHeader: true }}
          definition={{
            kind: 'Panel',
            spec: {
              queries,
              display: { name: '' },
              // The queries share one grid, on which the rows of a sparser query are not next to each other
              plugin: { kind: 'TimeSeriesChart', spec: { visual: { connectNulls: true } } },
            },
          }}
        />
      </DataQueriesProvider>
    </Box>
  );
}

// The queries read back from the URL lack the keys which hold undefined in the editor, such as the default datasource
function isSameAsInUrl(queries: QueryDefinition[], queriesOfUrl: QueryDefinition[]): boolean {
  return JSON.stringify(queries) === JSON.stringify(queriesOfUrl);
}

/** Explorer which runs InfluxDB queries and shows their results as a table or a graph. */
export function InfluxDBExplorer(): ReactElement {
  const {
    data: { tab = 'table', queries = [] },
    setData,
  } = useExplorerManagerContext<InfluxDBExplorerQueryParams>();

  const [queryDefinitions, setQueryDefinitions] = useState<QueryDefinition[]>(queries);

  const { refresh } = useTimeRange();

  const handleQueryRun = (): void => {
    setData({ tab, queries: queryDefinitions });
    // Query keys are built from the query content, so running unchanged queries again would only hit the cache.
    if (isSameAsInUrl(queryDefinitions, queries)) {
      refresh();
    }
  };

  return (
    <Stack gap={2} sx={{ width: '100%' }}>
      <MultiQueryEditor
        queryTypes={['TimeSeriesQuery']}
        onChange={(state) => setQueryDefinitions(state)}
        queries={queryDefinitions}
        onQueryRun={handleQueryRun}
        filteredQueryPlugins={FILTERED_QUERY_PLUGINS}
      />
      <Tabs
        value={tab}
        onChange={(_, state) => setData({ tab: state, queries })}
        variant="scrollable"
        sx={{ borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab value="table" label="Table" />
        <Tab value="graph" label="Graph" />
      </Tabs>
      {tab === 'table' && <InfluxDBExplorerTable queries={queries} height={PANEL_PREVIEW_HEIGHT} />}
      {tab === 'graph' && <TimeSeriesPanel queries={queries} />}
    </Stack>
  );
}
