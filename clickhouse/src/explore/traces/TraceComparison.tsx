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

import { Box, LinearProgress, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { ErrorAlert } from '@perses-dev/components';
import { useAllVariableValues, useDatasourceStore, useTimeRange } from '@perses-dev/plugin-system';
import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useState } from 'react';

import { rankDifferences } from '../../insights/compare';
import { DifferenceList } from '../../insights/DifferenceList';
import { executeQuery } from '../../model/execute-query';
import { telemetryOf } from '../../model/telemetry';
import { useSchemaSource } from '../../model/use-schema';
import type { ClickHouseTraceQuerySpec } from '../../queries/click-house-trace-query/click-house-trace-query-types';
import { builderOf } from '../query-filters';
import type { SpanSelection } from './compare-query';
import { compareQuery, compareSource, readComparison, SELECTION_LABELS } from './compare-query';

export interface TraceComparisonProps {
  /** The trace search whose spans are compared. */
  spec: Partial<ClickHouseTraceQuerySpec>;
  height: number;
  /** Keeps the spans with a value of an attribute. */
  onFilter: (attribute: string, value: string) => void;
}

/**
 * TraceComparison tells what sets the slowest spans, or the spans in error, apart from the other spans of a trace
 * search: the values of their attributes that are more frequent among them.
 */
export function TraceComparison({ spec, height, onFilter }: TraceComparisonProps): ReactElement {
  const [selection, setSelection] = useState<SpanSelection>('slowest');
  const datasourceStore = useDatasourceStore();
  const variableState = useAllVariableValues();
  const { absoluteTimeRange } = useTimeRange();
  const telemetry = telemetryOf(useSchemaSource(spec.datasource).client);
  const builder = builderOf('traces', { query: spec.query ?? '', builder: spec.builder });
  const source = compareSource(builder, spec.table || telemetry.traces.table);
  const statement = compareQuery(selection, source);

  const { data, error, isFetching } = useQuery({
    queryKey: [
      'clickhouse-explorer-compare',
      spec.datasource ?? null,
      statement,
      absoluteTimeRange.start.getTime(),
      absoluteTimeRange.end.getTime(),
    ],
    queryFn: ({ signal }) =>
      executeQuery(
        { datasource: spec.datasource, query: statement },
        { datasourceStore, variableState, timeRange: absoluteTimeRange, comment: 'perses:explorer-compare' },
        signal,
      ),
    retry: false,
  });
  const comparison = data && readComparison(data, selection);

  return (
    <Stack spacing={1.5} sx={{ height, overflowY: 'auto' }}>
      <Stack direction="row" alignItems="center" spacing={2}>
        <ToggleButtonGroup
          exclusive
          size="small"
          color="primary"
          aria-label="Spans compared with the other ones"
          value={selection}
          onChange={(_event, next: SpanSelection | null) => next && setSelection(next)}
        >
          <ToggleButton value="slowest">Slowest 10%</ToggleButton>
          <ToggleButton value="errors">Errors</ToggleButton>
        </ToggleButtonGroup>
        <Typography variant="body2" color="text.secondary">
          {builder
            ? 'The spans of the search are compared: the values more frequent among the selected ones come first.'
            : `The search is not one the builder writes: every span of ${source.table} is compared.`}
        </Typography>
      </Stack>
      {isFetching ? <LinearProgress aria-label="Comparing the spans" /> : null}
      {error ? <ErrorAlert error={error} /> : null}
      {comparison ? (
        <Box>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
            {comparison.totals.selected} selected spans, {comparison.totals.baseline} other spans
          </Typography>
          <DifferenceList
            differences={rankDifferences(comparison.counts, comparison.totals)}
            selectedLabel={SELECTION_LABELS[selection]}
            baselineLabel="Other spans"
            onFilter={builder ? onFilter : undefined}
          />
        </Box>
      ) : null}
    </Stack>
  );
}
