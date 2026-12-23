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

import { EditorView } from '@codemirror/view';
import { useTheme, CircularProgress, InputLabel, Stack, IconButton, Tooltip } from '@mui/material';
import type { StatusError } from '@perses-dev/client';
import { ErrorAlert } from '@perses-dev/components';
import { InterpolatedQueryButton, InterpolatedQueryView, useReplaceVariablesInString } from '@perses-dev/plugin-system';
import type { CompleteConfiguration } from '@prometheus-io/codemirror-promql';
import { PromQLExtension } from '@prometheus-io/codemirror-promql';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactCodeMirrorProps } from '@uiw/react-codemirror';
import CodeMirror from '@uiw/react-codemirror';
import CloseIcon from 'mdi-material-ui/Close';
import FileTreeIcon from 'mdi-material-ui/FileTree';
import type { ReactElement, ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';

import type { ParseQueryResponse, PrometheusDatasourceSelector } from '../model';
import { replacePromBuiltinVariables } from '../plugins/prometheus-time-series-query/replace-prom-builtin-variables';
import { formatNode } from './promql/format';
import { useParseQuery } from './query';
import TreeNode from './TreeNode';

const treeViewStr = 'Tree View';
const treeViewOpenStr = 'Open ' + treeViewStr;
const treeViewCloseStr = 'Close ' + treeViewStr;

// Delay before parsing the edited query for the interpolated query and the tree view
const EDITED_QUERY_PARSE_DEBOUNCE_MS = 300;

export type PromQLEditorProps = {
  completeConfig: CompleteConfiguration;
  datasource: PrometheusDatasourceSelector;
  isReadOnly?: boolean;
  treeViewMetadata?: {
    minStepMs: number;
    intervalMs: number;
  };
} & Omit<ReactCodeMirrorProps, 'theme' | 'extensions'>;

type ParseQueryResult = UseQueryResult<ParseQueryResponse, StatusError>;

/**
 * Syntax highlighting of the interpolated query. Falls back to the raw query (undefined) when the parse is unavailable:
 * invalid query, datasource error, or datasource client not loaded (the parse query is then disabled, not loading).
 * Also falls back while the parse of an edited query is pending: the previous parse result, kept as placeholder data
 * by the query client, would show an outdated query.
 */
function getHighlightedQuery({ isLoading, isPlaceholderData, data }: ParseQueryResult): ReactNode {
  if (isLoading) {
    return <CircularProgress size="1rem" />;
  }
  if (data?.data && !isPlaceholderData) {
    return formatNode(data.data, true);
  }
  return undefined;
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedValue(value), delayMs);
    return (): void => clearTimeout(timeout);
  }, [value, delayMs]);
  return debouncedValue;
}

function useInterpolatedQuery(
  query: string | undefined,
  treeViewMetadata: PromQLEditorProps['treeViewMetadata'],
): string | undefined {
  const queryExpr = useReplaceVariablesInString(query);
  if (queryExpr && treeViewMetadata) {
    return replacePromBuiltinVariables(queryExpr, treeViewMetadata.minStepMs, treeViewMetadata.intervalMs);
  }
  return queryExpr;
}

interface TreeViewPanelProps {
  parseQuery: ParseQueryResult;
  datasource: PrometheusDatasourceSelector;
  onClose: () => void;
}

function TreeViewPanel({ parseQuery, datasource, onClose }: TreeViewPanelProps): ReactElement {
  const theme = useTheme();
  const { data: parseQueryResponse, isPending, error } = parseQuery;

  return (
    <div style={{ border: `1px solid ${theme.palette.divider}`, position: 'relative' }}>
      <Tooltip title={treeViewCloseStr}>
        <IconButton
          aria-label={treeViewCloseStr}
          onClick={onClose}
          sx={{ position: 'absolute', top: '5px', right: '5px' }}
          size="small"
          key="tree-view-close-button"
        >
          <CloseIcon sx={{ fontSize: '18px' }} />
        </IconButton>
      </Tooltip>
      {error ? (
        // Here the user is able to hide the error alert
        <ErrorAlert
          error={{
            name: `${treeViewStr} not available`,
            message: error.message,
          }}
        />
      ) : (
        <div
          style={{
            padding: `${theme.spacing(1.5)} ${theme.spacing(1.5)} 0 ${theme.spacing(1.5)}`, // let paddingBottom at 0 because nodes have margin-bottom
            overflowX: 'auto',
            backgroundColor: theme.palette.background.default,
          }}
        >
          {isPending && <CircularProgress />}
          {!isPending && parseQueryResponse?.data && (
            <TreeNode node={parseQueryResponse.data} reverse={false} childIdx={0} datasource={datasource} />
          )}
        </div>
      )}
    </div>
  );
}

export function PromQLEditor({
  completeConfig,
  datasource,
  isReadOnly,
  treeViewMetadata,
  value,
  onChange,
  ...rest
}: PromQLEditorProps): ReactElement {
  const theme = useTheme();

  const isDarkMode = theme.palette.mode === 'dark';
  const [isTreeViewVisible, setTreeViewVisible] = useState(false);
  const [isInterpolatedQueryVisible, setInterpolatedQueryVisible] = useState(false);
  const readOnly = isReadOnly ?? false;

  // The query editors only update `value` on blur, to avoid re-running the panel preview on each keystroke.
  // The interpolated query and the tree view follow the text being edited instead, resynced when `value` changes.
  const [editedValue, setEditedValue] = useState(value);
  const [lastSyncedValue, setLastSyncedValue] = useState(value);
  if (value !== lastSyncedValue) {
    setLastSyncedValue(value);
    setEditedValue(value);
  }

  const handleChange: ReactCodeMirrorProps['onChange'] = (newValue, viewUpdate) => {
    setEditedValue(newValue);
    onChange?.(newValue, viewUpdate);
  };

  const promQLExtension = useMemo(() => {
    return new PromQLExtension().activateLinter(false).setComplete(completeConfig).asExtension();
  }, [completeConfig]);

  const editedQueryExpr = useInterpolatedQuery(editedValue, treeViewMetadata);
  const debouncedQueryExpr = useDebouncedValue(editedQueryExpr, EDITED_QUERY_PARSE_DEBOUNCE_MS);
  const isParseUpToDate = debouncedQueryExpr === editedQueryExpr;

  // The parsed AST is shared by the tree view and the syntax highlighting of the interpolated query
  const parseQuery = useParseQuery(
    debouncedQueryExpr ?? '',
    datasource,
    (isTreeViewVisible || isInterpolatedQueryVisible) && !!debouncedQueryExpr,
  );

  const handleShowTreeView = (): void => {
    setTreeViewVisible(!isTreeViewVisible);
  };

  return (
    <Stack position="relative">
      <InputLabel // reproduce the same kind of input label that regular MUI TextFields have
        shrink
        sx={{
          position: 'absolute',
          top: '-12px',
          left: '10px',
          padding: '0 4px',
          color: theme.palette.text.primary,
          zIndex: 1,
        }}
      >
        PromQL Expression
      </InputLabel>
      {/* TODO: We need to wait for this to be merged, then we need to add proper e2e for some scenarios */}
      <CodeMirror
        data-testid="promql_expression_editor"
        {...rest}
        value={value}
        onChange={handleChange}
        style={{ border: `1px solid ${theme.palette.divider}` }}
        theme={isDarkMode ? 'dark' : 'light'}
        readOnly={readOnly}
        basicSetup={{
          highlightActiveLine: false,
          highlightActiveLineGutter: false,
          foldGutter: false,
        }}
        extensions={[
          EditorView.lineWrapping,
          promQLExtension,
          EditorView.theme({
            '.cm-content': {
              paddingTop: '8px',
              paddingBottom: '8px',
              paddingRight: '72px', // offset for the interpolated query and tree view buttons
            },
          }),
        ]}
        placeholder="Example: sum(rate(http_requests_total[5m]))"
      />
      {editedQueryExpr && (
        <>
          <InterpolatedQueryButton
            open={isInterpolatedQueryVisible}
            onClick={() => setInterpolatedQueryVisible(!isInterpolatedQueryVisible)}
            sx={{ position: 'absolute', right: '37px', top: '5px' }}
          />
          <Tooltip title={isTreeViewVisible ? treeViewCloseStr : treeViewOpenStr}>
            <IconButton
              aria-label={isTreeViewVisible ? treeViewCloseStr : treeViewOpenStr}
              onClick={handleShowTreeView}
              sx={{ position: 'absolute', right: '5px', top: '5px' }}
              size="small"
              key="tree-view-button"
            >
              <FileTreeIcon sx={{ fontSize: '18px' }} />
            </IconButton>
          </Tooltip>
          {isInterpolatedQueryVisible && (
            <InterpolatedQueryView query={editedQueryExpr} onClose={() => setInterpolatedQueryVisible(false)}>
              {isParseUpToDate ? getHighlightedQuery(parseQuery) : undefined}
            </InterpolatedQueryView>
          )}
          {isTreeViewVisible && debouncedQueryExpr && (
            <TreeViewPanel parseQuery={parseQuery} datasource={datasource} onClose={() => setTreeViewVisible(false)} />
          )}
        </>
      )}
    </Stack>
  );
}
