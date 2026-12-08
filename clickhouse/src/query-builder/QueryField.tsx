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

import { Alert, Box, Button, InputLabel, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEvent } from '@perses-dev/plugin-system';
import type { QueryClient } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { QueryHelpKind } from '../components/query-help';
import { QueryHelp } from '../components/QueryHelp';
import { SQLField } from '../components/SQLField';
import type { ClickHouseDatasourceSelectValue } from '../model/click-house-selectors';
import type { TableInfo } from '../model/schema';
import { detectSignal, guessSignal, parseTableName, tableQueryName } from '../model/schema';
import type { SchemaSource } from '../model/use-schema';
import { columnsQueryOptions, tablesQueryOptions, useSchemaSource } from '../model/use-schema';
import { buildQuery } from './build-query';
import { formatSql, isSameStatement, parseQuery } from './parse-query';
import { createBuilder, KIND_SIGNALS } from './presets';
import type { ClickHouseQueryBuilderSpec, QueryBuilderKind } from './query-builder-types';
import { QueryBuilder } from './QueryBuilder';

type EditorMode = 'builder' | 'sql';

/** A statement the builder read, and the one it wrote from it. */
interface Rewrite {
  from: string;
  to: string;
}

/** A statement the builder can not write, and why. */
interface Refusal {
  query: string;
  reason: string;
}

// Tables whose columns are read to find the one holding the telemetry of a query.
const MAX_CANDIDATES = 5;

export interface QueryFieldProps {
  /** The kind of query the builder writes. */
  kind: QueryBuilderKind;
  /** What the query is written for: it selects the help displayed under the query. */
  helpKind: QueryHelpKind;
  /** Title of the query. */
  label: string;
  placeholder?: string;
  /** Datasource of the query: the builder suggests its tables and columns. */
  datasource: ClickHouseDatasourceSelectValue | undefined;
  query: string | undefined;
  /** State of the builder, when it wrote the query. */
  builder: ClickHouseQueryBuilderSpec | undefined;
  /** Called with the statement and, when the builder wrote it, with the state of the builder. */
  onChange: (query: string, builder: ClickHouseQueryBuilderSpec | undefined) => void;
  /** Settings a new builder starts with, such as the format of the result. */
  initialBuilder?: Partial<ClickHouseQueryBuilderSpec>;
  isReadonly?: boolean;
}

// Finds the table holding the telemetry of the query in the database of the datasource, and returns the builder
// reading it. The OpenTelemetry tables are recognized by their columns.
async function findBuilder(
  queryClient: QueryClient,
  source: SchemaSource,
  kind: QueryBuilderKind,
  initial: ClickHouseQueryBuilderSpec,
): Promise<ClickHouseQueryBuilderSpec> {
  const signal = KIND_SIGNALS[kind];
  const tables = await queryClient.fetchQuery(tablesQueryOptions(source));
  const candidates = tables
    .filter((table) => table.isInDefaultDatabase && guessSignal(table.name) === signal)
    .slice(0, MAX_CANDIDATES);
  // The first table that fits is enough: the columns of the next ones are not read.
  const tryCandidate = async (index: number): Promise<ClickHouseQueryBuilderSpec> => {
    const table: TableInfo | undefined = candidates[index];
    const ref = table && parseTableName(tableQueryName(table));
    if (table === undefined) return initial;
    if (ref === undefined) return tryCandidate(index + 1);
    const columns = await queryClient.fetchQuery(columnsQueryOptions(source, ref));
    if (detectSignal(columns) !== signal) return tryCandidate(index + 1);
    return createBuilder(kind, tableQueryName(table), columns, initial);
  };
  return tryCandidate(0);
}

// A builder that has nothing selected yet: the one a new query starts with.
function isEmptyBuilder(builder: ClickHouseQueryBuilderSpec): boolean {
  return builder.table === '' && Object.keys(builder).every((key) => key === 'table' || key === 'format');
}

/**
 * QueryField edits the statement of a query, either as SQL or with the query builder: a button switches between
 * them. The builder is optional: the statement it writes is the SQL of the query. Going back to the builder reads the
 * SQL into it, when the builder can write a statement returning the same rows.
 */
export function QueryField(props: QueryFieldProps): ReactElement {
  const { kind, helpKind, label, placeholder, datasource, builder, onChange, initialBuilder, isReadonly } = props;
  const query = props.query ?? '';
  const queryClient = useQueryClient();
  const source = useSchemaSource(datasource);
  // The builder left for SQL: it comes back as it was as long as its query is not edited.
  const [leftBuilder, setLeftBuilder] = useState<ClickHouseQueryBuilderSpec>();
  const written = builder === undefined ? '' : buildQuery(kind, builder);

  // True while the table of a new builder is looked for.
  const [isStarting, setIsStarting] = useState(false);
  // The SQL the builder last read, when it wrote it differently, and the SQL it could not read.
  const [rewrite, setRewrite] = useState<Rewrite>();
  const [refusal, setRefusal] = useState<Refusal>();

  // The table is looked for in the datasource first: the builder only starts if the query is still to write.
  const applyBuilder = useEvent((found: ClickHouseQueryBuilderSpec): void => {
    setIsStarting(false);
    if ((builder === undefined || isEmptyBuilder(builder)) && query.trim() === '') {
      onChange(buildQuery(kind, found), found);
    }
  });

  // A new query starts in the builder, without a table: once the datasource is loaded, the builder reads the
  // OpenTelemetry table of the query, with the settings of the editor, as when the builder is selected.
  const hasStarted = useRef(false);
  const startNewBuilder = useEvent((client: SchemaSource['client']): void => {
    if (hasStarted.current || isReadonly || builder === undefined || !isEmptyBuilder(builder) || query.trim() !== '') {
      return;
    }
    const initial: ClickHouseQueryBuilderSpec = { ...initialBuilder, ...builder };
    if (KIND_SIGNALS[kind] === undefined) {
      hasStarted.current = true;
      // Time series are read from any table: only the settings of the editor apply.
      if (Object.keys(initialBuilder ?? {}).some((key) => !(key in builder))) onChange(query, initial);
      return;
    }
    if (client === undefined) return;
    hasStarted.current = true;
    setIsStarting(true);
    findBuilder(queryClient, source, kind, initial)
      .catch(() => initial)
      .then(applyBuilder);
  });
  useEffect(() => startNewBuilder(source.client), [source.client, startNewBuilder]);

  const startBuilder = (): void => {
    const initial: ClickHouseQueryBuilderSpec = { table: '', ...initialBuilder };
    // A query written by hand is kept until a table is chosen. Time series can be read from any table.
    if (query.trim() !== '' || KIND_SIGNALS[kind] === undefined || source.client === undefined) {
      onChange(query, initial);
      return;
    }
    setIsStarting(true);
    findBuilder(queryClient, source, kind, initial)
      .catch(() => initial)
      .then(applyBuilder);
  };

  const handleModeChange = (mode: EditorMode | null): void => {
    // Clicking the selected mode again must not unselect it.
    if (mode === null || isReadonly || isStarting || (mode === 'builder') === (builder !== undefined)) return;
    if (mode === 'sql') {
      setLeftBuilder(builder);
      onChange(query, undefined);
    } else if (leftBuilder !== undefined && buildQuery(kind, leftBuilder) === query) {
      onChange(query, leftBuilder);
    } else if (query.trim() === '') {
      startBuilder();
    } else {
      readQuery();
    }
  };

  // Reads the SQL into the builder, or tells why the builder can not write it.
  const readQuery = (): void => {
    const parsed = parseQuery(kind, query);
    if ('reason' in parsed) {
      setRefusal({ query, reason: parsed.reason });
      return;
    }
    const statement = buildQuery(kind, parsed.builder);
    setRefusal(undefined);
    setRewrite(isSameStatement(statement, query) ? undefined : { from: query, to: statement });
    onChange(statement, parsed.builder);
  };

  const handleBuilderChange = (next: ClickHouseQueryBuilderSpec): void => {
    const statement = buildQuery(kind, next);
    // Until the builder has a table, it writes nothing: a query written by hand is left as it is.
    onChange(statement === '' && written === '' ? query : statement, next);
  };

  return (
    <Stack spacing={1}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
        <InputLabel sx={{ fontWeight: 500, color: 'text.primary', flex: 1 }}>{label}</InputLabel>
        {/* The builder lays out the statement it writes itself. */}
        {builder === undefined && !isReadonly && query.trim() !== '' ? (
          <Button
            size="small"
            onClick={() => onChange(formatSql(query), undefined)}
            sx={{ textTransform: 'none', py: 0.25 }}
          >
            Format
          </Button>
        ) : null}
        <ToggleButtonGroup
          exclusive
          size="small"
          color="primary"
          aria-label="Query editor"
          value={builder === undefined ? 'sql' : 'builder'}
          onChange={(_event, mode: EditorMode | null) => handleModeChange(mode)}
          disabled={isReadonly || isStarting}
          sx={{ '& .MuiToggleButton-root': { py: 0.25, px: 1.25, textTransform: 'none' } }}
        >
          <ToggleButton value="builder">Builder</ToggleButton>
          <ToggleButton value="sql">SQL</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {builder === undefined && refusal !== undefined && refusal.query === query ? (
        <Alert
          severity="info"
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                setRefusal(undefined);
                startBuilder();
              }}
            >
              Start a new query
            </Button>
          }
        >
          The builder can not edit this query: {refusal.reason}.
        </Alert>
      ) : null}
      {builder !== undefined && rewrite !== undefined && rewrite.to === query ? (
        <Alert
          severity="info"
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                setRewrite(undefined);
                onChange(rewrite.from, undefined);
              }}
            >
              Restore the SQL
            </Button>
          }
        >
          The builder wrote this query its own way: the names and the order of its columns, the sorting of its rows or
          its limit may differ from the SQL.
        </Alert>
      ) : null}
      {builder === undefined ? (
        <SQLField
          label={label}
          hideLabel
          value={query}
          onChange={(next) => onChange(next, undefined)}
          datasource={datasource}
          placeholder={placeholder}
          isReadonly={isReadonly}
        />
      ) : (
        <>
          <QueryBuilder
            kind={kind}
            datasource={datasource}
            value={builder}
            onChange={handleBuilderChange}
            isReadonly={isReadonly}
          />
          {query !== '' && query !== written ? (
            <Typography variant="caption" color="warning.main">
              {written === ''
                ? 'The query below was not written by the builder: it is replaced once a table is selected.'
                : 'The query below was not written by the builder: it is replaced once the builder is edited.'}
            </Typography>
          ) : null}
          <Box
            component="pre"
            aria-label={`${label} written by the builder`}
            sx={{
              margin: 0,
              padding: 1,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              backgroundColor: 'background.default',
              color: query === '' ? 'text.disabled' : 'text.primary',
              fontSize: '12px',
              fontFamily: 'Monaco, Menlo, "Ubuntu Mono", monospace',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
            }}
          >
            {query === '' ? 'Select a table: the builder writes the query here.' : query}
          </Box>
        </>
      )}
      <QueryHelp
        kind={helpKind}
        isBuilder={builder !== undefined}
        onUseExample={isReadonly ? undefined : (example): void => onChange(example, undefined)}
      />
    </Stack>
  );
}
