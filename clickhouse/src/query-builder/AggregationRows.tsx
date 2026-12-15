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

import { Button, IconButton, InputLabel, MenuItem, Stack, TextField } from '@mui/material';
import ArrowDownIcon from 'mdi-material-ui/ArrowDown';
import ArrowUpIcon from 'mdi-material-ui/ArrowUp';
import CloseIcon from 'mdi-material-ui/Close';
import PlusIcon from 'mdi-material-ui/Plus';
import type { ReactElement } from 'react';

import { DraftTextField } from '../components/DraftTextField';
import { defaultAlias } from './build-query';
import type { BuilderSchema } from './builder-schema';
import { aggregationOptions } from './builder-schema';
import type { AggregationFunction, QueryBuilderAggregation } from './query-builder-types';
import { AGGREGATION_FUNCTIONS } from './query-builder-types';
import { SuggestInput } from './SuggestInput';
import { useRowKeys } from './use-row-keys';

const FUNCTION_LABELS: Record<AggregationFunction, string> = {
  count: 'Count',
  rate: 'Rate (per second)',
  count_distinct: 'Count distinct',
  sum: 'Sum',
  avg: 'Average',
  min: 'Min',
  max: 'Max',
  p50: 'P50',
  p90: 'P90',
  p95: 'P95',
  p99: 'P99',
};

const NEW_AGGREGATION: QueryBuilderAggregation = { function: 'count' };

/** needsColumn reports whether an aggregation function reads a column: counting rows does not. */
export function needsColumn(aggregation: AggregationFunction): boolean {
  return aggregation !== 'count' && aggregation !== 'rate';
}

interface AggregationRowProps {
  aggregation: QueryBuilderAggregation;
  schema: BuilderSchema;
  onChange: (next: QueryBuilderAggregation) => void;
  /** Undefined for the only value of a query, which can not be removed. */
  onRemove: (() => void) | undefined;
  /** Move the value before, or after, the next one. Undefined for the only value of a query. */
  onMove: ((offset: -1 | 1) => void) | undefined;
  isFirst: boolean;
  isLast: boolean;
  isReadonly?: boolean;
}

function AggregationRow(props: AggregationRowProps): ReactElement {
  const { aggregation, schema, onChange, onRemove, onMove, isFirst, isLast, isReadonly } = props;
  const hasColumn = needsColumn(aggregation.function);
  const isIncomplete = hasColumn && !aggregation.column?.trim();

  const handleFunctionChange = (next: AggregationFunction): void => {
    // Counting rows reads no column.
    const { column, ...rest } = aggregation;
    onChange({ ...rest, function: next, ...(needsColumn(next) && column !== undefined && { column }) });
  };

  return (
    <Stack direction="row" spacing={1} alignItems="flex-start">
      <TextField
        select
        size="small"
        label="Function"
        value={aggregation.function}
        onChange={(event) => handleFunctionChange(event.target.value as AggregationFunction)}
        slotProps={{ input: { readOnly: isReadonly } }}
        sx={{ width: 190, flexShrink: 0 }}
      >
        {AGGREGATION_FUNCTIONS.map((name) => (
          <MenuItem key={name} value={name}>
            {FUNCTION_LABELS[name]}
          </MenuItem>
        ))}
      </TextField>
      {hasColumn ? (
        <SuggestInput
          label="Column"
          value={aggregation.column ?? ''}
          options={aggregationOptions(aggregation.function, schema.columns, schema.mapKeys)}
          isLoading={schema.isLoading}
          onChange={(column) => onChange({ ...aggregation, column })}
          isReadonly={isReadonly}
          placeholder="Column or expression, e.g. Duration / 1e6"
          error={isIncomplete}
          helperText={isIncomplete ? 'Select the column to read.' : undefined}
          sx={{ flex: '1 1 60%' }}
        />
      ) : null}
      <DraftTextField
        label="Name"
        value={aggregation.alias}
        onChange={(alias) => {
          const { alias: _previous, ...rest } = aggregation;
          onChange(alias.trim() === '' ? rest : { ...rest, alias: alias.trim() });
        }}
        // The name the value gets by default.
        placeholder={defaultAlias(aggregation)}
        isReadonly={isReadonly}
        sx={{ flex: '1 1 40%' }}
      />
      {isReadonly || onMove === undefined ? null : (
        // The order of the values is the one of the columns of the result: a table is sorted by its first value.
        <Stack direction="row" sx={{ mt: 0.5, flexShrink: 0 }}>
          <IconButton aria-label="Move value up" size="small" disabled={isFirst} onClick={() => onMove(-1)}>
            <ArrowUpIcon fontSize="small" />
          </IconButton>
          <IconButton aria-label="Move value down" size="small" disabled={isLast} onClick={() => onMove(1)}>
            <ArrowDownIcon fontSize="small" />
          </IconButton>
        </Stack>
      )}
      {isReadonly || onRemove === undefined ? null : (
        <IconButton aria-label="Remove value" size="small" onClick={onRemove} sx={{ mt: 0.5 }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      )}
    </Stack>
  );
}

export interface AggregationRowsProps {
  aggregations: QueryBuilderAggregation[];
  schema: BuilderSchema;
  onChange: (next: QueryBuilderAggregation[]) => void;
  isReadonly?: boolean;
}

/** AggregationRows edits the values of a time series query: what is computed from the rows of each interval. */
export function AggregationRows({ aggregations, schema, onChange, isReadonly }: AggregationRowsProps): ReactElement {
  // A query always has a value: the number of rows when none is set.
  const rows = aggregations.length > 0 ? aggregations : [NEW_AGGREGATION];
  const { keys, removeKey, moveKey } = useRowKeys(rows.length);

  const handleRemove = (index: number): void => {
    removeKey(index);
    onChange(rows.filter((_current, position) => position !== index));
  };

  const handleMove = (index: number, offset: -1 | 1): void => {
    const target = index + offset;
    if (target < 0 || target >= rows.length) return;
    moveKey(index, target);
    const moved = [...rows];
    const [aggregation] = moved.splice(index, 1);
    if (aggregation !== undefined) moved.splice(target, 0, aggregation);
    onChange(moved);
  };

  return (
    <Stack spacing={1}>
      <InputLabel sx={{ fontWeight: 500, color: 'text.primary' }}>Values</InputLabel>
      {rows.map((aggregation, index) => (
        <AggregationRow
          key={keys[index]}
          aggregation={aggregation}
          schema={schema}
          onChange={(next) => onChange(rows.map((current, position) => (position === index ? next : current)))}
          onRemove={rows.length > 1 ? (): void => handleRemove(index) : undefined}
          onMove={rows.length > 1 ? (offset): void => handleMove(index, offset) : undefined}
          isFirst={index === 0}
          isLast={index === rows.length - 1}
          isReadonly={isReadonly}
        />
      ))}
      {isReadonly ? null : (
        <Button
          size="small"
          variant="outlined"
          startIcon={<PlusIcon />}
          onClick={() => onChange([...rows, NEW_AGGREGATION])}
          sx={{ alignSelf: 'flex-start' }}
        >
          Add value
        </Button>
      )}
    </Stack>
  );
}
