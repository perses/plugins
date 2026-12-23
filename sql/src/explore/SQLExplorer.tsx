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
import isEqual from 'lodash/isEqual';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { useResizeObserver } from 'use-resize-observer';

interface SQLExplorerQueryParams {
  tab?: string;
  queries?: QueryDefinition[];
}

const PANEL_PREVIEW_HEIGHT = 700;
const FILTERED_QUERY_PLUGINS = ['SQLTimeSeriesQuery'];

function TimeSeriesPanel({ queries }: { queries: QueryDefinition[] }): ReactElement {
  const { width, ref: boxRef } = useResizeObserver();
  const height = PANEL_PREVIEW_HEIGHT;

  const suggestedStepMs = useSuggestedStepMs(width);

  return (
    <Box ref={boxRef} height={height}>
      <DataQueriesProvider definitions={queries} options={{ suggestedStepMs, mode: 'range' }}>
        <Panel
          panelOptions={{
            hideHeader: true,
          }}
          definition={{
            kind: 'Panel',
            spec: {
              queries: queries,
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

function DataTable({ queries }: { queries: QueryDefinition[] }): ReactElement {
  const height = PANEL_PREVIEW_HEIGHT;

  return (
    <Box height={height}>
      <DataQueriesProvider definitions={queries} options={{ mode: 'instant' }}>
        <Panel
          panelOptions={{
            hideHeader: true,
          }}
          definition={{
            kind: 'Panel',
            spec: { queries: queries, display: { name: '' }, plugin: { kind: 'TimeSeriesTable', spec: {} } },
          }}
        />
      </DataQueriesProvider>
    </Box>
  );
}

// The queries read back from the URL lack the keys which hold undefined in the editor, such as the default datasource
function isSameAsInUrl(queries: QueryDefinition[], queriesOfUrl: QueryDefinition[]): boolean {
  return isEqual(JSON.parse(JSON.stringify(queries)), queriesOfUrl);
}

export function SQLExplorer(): ReactElement {
  const {
    data: { tab = 'table', queries = [] },
    setData,
  } = useExplorerManagerContext<SQLExplorerQueryParams>();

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
      <Tabs
        value={tab}
        onChange={(_, state) => setData({ tab: state, queries })}
        variant="scrollable"
        sx={{ borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab value="table" label="Table" />
        <Tab value="graph" label="Graph" />
      </Tabs>
      <Stack gap={1}>
        {tab === 'table' && (
          <Stack>
            <MultiQueryEditor
              queryTypes={['TimeSeriesQuery']}
              onChange={(state) => setQueryDefinitions(state)}
              queries={queryDefinitions}
              onQueryRun={handleQueryRun}
              filteredQueryPlugins={FILTERED_QUERY_PLUGINS}
            />
            <DataTable queries={queries} />
          </Stack>
        )}
        {tab === 'graph' && (
          <Stack>
            <MultiQueryEditor
              queryTypes={['TimeSeriesQuery']}
              onChange={(state) => setQueryDefinitions(state)}
              queries={queryDefinitions}
              onQueryRun={handleQueryRun}
              filteredQueryPlugins={FILTERED_QUERY_PLUGINS}
            />
            <TimeSeriesPanel queries={queries} />
          </Stack>
        )}
      </Stack>
    </Stack>
  );
}
