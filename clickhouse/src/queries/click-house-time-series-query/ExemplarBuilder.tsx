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

import { Box, FormControlLabel, FormHelperText, Stack, Switch } from '@mui/material';
import type { ReactElement } from 'react';

import type { ClickHouseDatasourceSelectValue } from '../../model/click-house-selectors';
import { parseTableName } from '../../model/schema';
import { useColumns, useSchemaSource } from '../../model/use-schema';
import { buildExemplarQuery } from '../../query-builder/build-query';
import type { ClickHouseQueryBuilderSpec } from '../../query-builder/query-builder-types';

// Columns the exemplars are read with: the ones of the spans of the OpenTelemetry Collector.
const TRACE_COLUMNS = ['TraceId', 'SpanId'];
const MONOSPACE = 'Monaco, Menlo, "Ubuntu Mono", monospace';

export interface ExemplarBuilderProps {
  builder: ClickHouseQueryBuilderSpec;
  datasource: ClickHouseDatasourceSelectValue | undefined;
  /** Called with the state of the builder and the exemplar query it writes, or without when it writes none. */
  onChange: (builder: ClickHouseQueryBuilderSpec, exemplarQuery: string | undefined) => void;
  isReadonly?: boolean;
}

/**
 * withBuilderExemplars returns a spec whose exemplar query follows its builder: the builder writes it while its
 * exemplars are on, and removes it when they are turned off, e.g. when another table is selected.
 */
export function withBuilderExemplars<Spec extends { builder?: ClickHouseQueryBuilderSpec; exemplarQuery?: string }>(
  next: Spec,
  previous: Spec,
): Spec {
  if (next.builder === undefined) return next;
  const { exemplarQuery: _previous, ...rest } = next;
  if (next.builder.exemplars) {
    const exemplarQuery = buildExemplarQuery(next.builder);
    return (exemplarQuery ? { ...rest, exemplarQuery } : rest) as Spec;
  }
  return (previous.builder?.exemplars ? rest : next) as Spec;
}

/**
 * ExemplarBuilder turns on the exemplars of a time series query of the builder: the rows with the highest value of
 * each interval, such as the slowest spans for a percentile of their duration, are drawn on the series with their
 * trace. It shows the query it writes.
 */
export function ExemplarBuilder({ builder, datasource, onChange, isReadonly }: ExemplarBuilderProps): ReactElement {
  const columns = useColumns(useSchemaSource(datasource), parseTableName(builder.table));
  const statement = buildExemplarQuery(builder);
  const hasTraces = TRACE_COLUMNS.every((name) => (columns.data ?? []).some((column) => column.name === name));
  const isOn = builder.exemplars === true;

  let help = 'The rows with the highest value of each interval are drawn on the series, with a link to their trace.';
  if (!statement) {
    help =
      'Exemplars are the rows behind a value computed from a column, such as the P95 of Duration / 1e6: add one to the values.';
  } else if (columns.isSuccess && !hasTraces) {
    help = 'Exemplars are read from a table with TraceId and SpanId columns, such as otel_traces.';
  }

  const toggle = (on: boolean): void => {
    const { exemplars: _previous, ...rest } = builder;
    onChange(on ? { ...builder, exemplars: true } : rest, on ? statement : undefined);
  };

  return (
    <Stack spacing={0.5}>
      <FormControlLabel
        label="Show exemplars"
        control={
          <Switch
            checked={isOn}
            disabled={isReadonly || (!isOn && (!statement || !hasTraces))}
            onChange={(event) => toggle(event.target.checked)}
          />
        }
      />
      <FormHelperText sx={{ mt: 0 }}>{help}</FormHelperText>
      {isOn && statement ? (
        <Box
          component="pre"
          aria-label="Exemplar query written by the builder"
          sx={{
            margin: 0,
            padding: 1,
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            backgroundColor: 'background.default',
            fontSize: '12px',
            fontFamily: MONOSPACE,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          {statement}
        </Box>
      ) : null}
    </Stack>
  );
}
