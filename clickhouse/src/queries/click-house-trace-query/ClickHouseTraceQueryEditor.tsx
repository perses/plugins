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

import { Stack } from '@mui/material';
import type { OptionsEditorProps } from '@perses-dev/plugin-system';
import type { ReactElement } from 'react';

import { ClickHouseDatasourceSelect, DraftTextField } from '../../components';
import { isTableName } from '../../model/sql';
import { telemetryOf } from '../../model/telemetry';
import { useSchemaSource, useTables } from '../../model/use-schema';
import { withQuery } from '../../query-builder/build-query';
import { tableOptions } from '../../query-builder/builder-schema';
import type { ClickHouseQueryBuilderSpec } from '../../query-builder/query-builder-types';
import { QueryField } from '../../query-builder/QueryField';
import { SuggestInput } from '../../query-builder/SuggestInput';
import type { ClickHouseTraceQuerySpec } from './click-house-trace-query-types';
import { DEFAULT_SEARCH_LIMIT } from './click-house-trace-query-types';

type ClickHouseTraceQueryEditorProps = OptionsEditorProps<ClickHouseTraceQuerySpec>;

// A statement has several words: a single one is a trace ID, or a variable holding one.
const SINGLE_WORD = /^\S+$/;

export function ClickHouseTraceQueryEditor(props: ClickHouseTraceQueryEditorProps): ReactElement {
  const { onChange, value, isReadonly } = props;
  const isTableValid = value.table === undefined || isTableName(value.table);
  const isTraceId = value.builder === undefined && SINGLE_WORD.test(value.query?.trim() ?? '');
  // The tables of the datasource are suggested, the ones of spans first.
  const source = useSchemaSource(value.datasource);
  const tables = useTables(source);
  // The traces table of the datasource is the one of the queries that do not name another one.
  const defaultTable = telemetryOf(source.client).traces.table;

  const handleLimitChange = (text: string): void => {
    const limit = Number(text);
    onChange({ ...value, limit: text.trim() !== '' && Number.isInteger(limit) && limit > 0 ? limit : undefined });
  };

  const handleQueryChange = (query: string, builder: ClickHouseQueryBuilderSpec | undefined): void => {
    const next = withQuery(value, query, builder);
    // The traces found are read from the table they are searched in: the one of the builder.
    if (builder !== undefined && isTableName(builder.table)) {
      if (builder.table === defaultTable) {
        // The default table is not written in the spec.
        delete next.table;
      } else {
        next.table = builder.table;
      }
    }
    onChange(next);
  };

  return (
    <Stack spacing={1.5}>
      <ClickHouseDatasourceSelect
        value={value.datasource}
        onChange={(datasource) => onChange({ ...value, datasource })}
        isReadonly={isReadonly}
      />
      <QueryField
        kind="traces"
        helpKind={isTraceId ? 'trace' : 'trace-search'}
        label="Trace ID or ClickHouse Query"
        placeholder="Enter a trace ID, or a ClickHouse SQL query returning the TraceId and Timestamp of the spans to search for"
        datasource={value.datasource}
        query={value.query}
        builder={value.builder}
        onChange={handleQueryChange}
        isReadonly={isReadonly}
      />
      <Stack direction="row" spacing={1.5}>
        {/* The builder names the table of the spans itself. */}
        {value.builder === undefined ? (
          <SuggestInput
            label="Trace Table"
            value={value.table ?? ''}
            options={tableOptions(tables.data ?? [], 'traces')}
            isLoading={tables.isFetching}
            onChange={(table) => onChange({ ...value, table: table.trim() || undefined })}
            placeholder={defaultTable}
            error={!isTableValid}
            helperText={
              isTableValid
                ? 'Table of the spans, in the OpenTelemetry schema: "table" or "database.table".'
                : 'Expected a table name: "table" or "database.table".'
            }
            isReadonly={isReadonly}
          />
        ) : null}
        {/* A trace ID displays a single trace: the limit is the one of the searches. */}
        {isTraceId ? null : (
          <DraftTextField
            label="Max Traces"
            type="number"
            value={value.limit === undefined ? '' : String(value.limit)}
            onChange={handleLimitChange}
            placeholder={String(DEFAULT_SEARCH_LIMIT)}
            helperText="Maximum number of traces returned by a search."
            isReadonly={isReadonly}
            sx={{ maxWidth: 220 }}
          />
        )}
      </Stack>
    </Stack>
  );
}
