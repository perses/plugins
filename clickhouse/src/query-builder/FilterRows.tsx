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
import CloseIcon from 'mdi-material-ui/Close';
import PlusIcon from 'mdi-material-ui/Plus';
import type { ReactElement } from 'react';
import { useState } from 'react';

import { useMapKeys, useValues } from '../model/use-schema';
import type { BuilderSchema } from './builder-schema';
import { columnOptions, suggestionConditions } from './builder-schema';
import type { FilterOperator, QueryBuilderFilter } from './query-builder-types';
import { FILTER_OPERATORS } from './query-builder-types';
import { SuggestInput, SuggestListInput } from './SuggestInput';
import { useRowKeys } from './use-row-keys';

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  '=': '=',
  '!=': '!=',
  '<': '<',
  '<=': '<=',
  '>': '>',
  '>=': '>=',
  in: 'in',
  'not in': 'not in',
  contains: 'contains',
  'not contains': 'does not contain',
  matches: 'matches regex',
  'not matches': 'does not match regex',
};

const NEW_FILTER: QueryBuilderFilter = { column: '', operator: '=', value: '' };

function isListOperator(operator: FilterOperator): boolean {
  return operator === 'in' || operator === 'not in';
}

function splitValues(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

interface FilterRowProps {
  filter: QueryBuilderFilter;
  schema: BuilderSchema;
  /** Conditions of the filters above the row: its suggestions are read from the rows meeting them. */
  conditions: string[];
  onChange: (next: QueryBuilderFilter) => void;
  onRemove: () => void;
  isReadonly?: boolean;
}

function FilterRow({ filter, schema, conditions, onChange, onRemove, isReadonly }: FilterRowProps): ReactElement {
  // The values of the column are only read once they are asked for.
  const [wantsValues, setWantsValues] = useState(false);
  const column = filter.column.trim();
  const { source, table, time } = schema;
  const mapKeys = useMapKeys(source, table, schema.columns, time, conditions);
  const values = useValues(source, table, column === '' ? undefined : column, time, wantsValues, conditions);
  const valueOptions = [
    ...(values.data ?? []).filter(({ value }) => value !== '').map(({ value }) => ({ value, group: 'Values' })),
    ...schema.variableOptions,
  ];
  const valueProps = {
    label: 'Value',
    options: valueOptions,
    isLoading: values.isFetching,
    isReadonly,
    onOpen: (): void => setWantsValues(true),
  };

  return (
    <Stack direction="row" spacing={1} alignItems="flex-start">
      <SuggestInput
        label="Column"
        value={filter.column}
        options={columnOptions(schema.columns, mapKeys.data ?? [])}
        isLoading={schema.isLoading || mapKeys.isFetching}
        onChange={(next) => onChange({ ...filter, column: next })}
        isReadonly={isReadonly}
        placeholder="Column or expression"
        sx={{ flex: '1 1 40%' }}
      />
      <TextField
        select
        size="small"
        label="Operator"
        value={filter.operator}
        onChange={(event) => onChange({ ...filter, operator: event.target.value as FilterOperator })}
        slotProps={{ input: { readOnly: isReadonly } }}
        sx={{ width: 170, flexShrink: 0 }}
      >
        {FILTER_OPERATORS.map((operator) => (
          <MenuItem key={operator} value={operator}>
            {OPERATOR_LABELS[operator]}
          </MenuItem>
        ))}
      </TextField>
      {isListOperator(filter.operator) ? (
        <SuggestListInput
          {...valueProps}
          value={splitValues(filter.value)}
          onChange={(next) => onChange({ ...filter, value: next.join(', ') })}
          placeholder="Values"
          sx={{ flex: '1 1 60%' }}
        />
      ) : (
        <SuggestInput
          {...valueProps}
          value={filter.value}
          onChange={(next) => onChange({ ...filter, value: next })}
          placeholder="Value or $variable"
          sx={{ flex: '1 1 60%' }}
        />
      )}
      {isReadonly ? null : (
        <IconButton aria-label="Remove filter" size="small" onClick={onRemove} sx={{ mt: 0.5 }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      )}
    </Stack>
  );
}

export interface FilterRowsProps {
  filters: QueryBuilderFilter[];
  schema: BuilderSchema;
  onChange: (next: QueryBuilderFilter[]) => void;
  isReadonly?: boolean;
}

/**
 * FilterRows edits the conditions the rows of a query have to meet. The suggestions of a filter follow the filters
 * above it: once a metric is selected, the attributes and values suggested are the ones of this metric.
 */
export function FilterRows({ filters, schema, onChange, isReadonly }: FilterRowsProps): ReactElement {
  const { keys, removeKey } = useRowKeys(filters.length);

  const handleRemove = (index: number): void => {
    removeKey(index);
    onChange(filters.filter((_current, position) => position !== index));
  };

  return (
    <Stack spacing={1}>
      <InputLabel sx={{ fontWeight: 500, color: 'text.primary' }}>Filters</InputLabel>
      {filters.map((filter, index) => (
        <FilterRow
          key={keys[index]}
          filter={filter}
          schema={schema}
          conditions={suggestionConditions(filters.slice(0, index))}
          onChange={(next) => onChange(filters.map((current, position) => (position === index ? next : current)))}
          onRemove={() => handleRemove(index)}
          isReadonly={isReadonly}
        />
      ))}
      {isReadonly ? null : (
        <Button
          size="small"
          variant="outlined"
          startIcon={<PlusIcon />}
          onClick={() => onChange([...filters, NEW_FILTER])}
          sx={{ alignSelf: 'flex-start' }}
        >
          Add filter
        </Button>
      )}
    </Stack>
  );
}
