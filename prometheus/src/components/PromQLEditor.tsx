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
import { Box, useTheme, CircularProgress, InputLabel, Stack, IconButton, Tooltip } from '@mui/material';
import type { StatusError } from '@perses-dev/client';
import { ErrorAlert } from '@perses-dev/components';
import { useReplaceVariablesInString } from '@perses-dev/plugin-system';
import type { CompleteConfiguration } from '@prometheus-io/codemirror-promql';
import { PromQLExtension } from '@prometheus-io/codemirror-promql';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactCodeMirrorProps, ReactCodeMirrorRef } from '@uiw/react-codemirror';
import CodeMirror from '@uiw/react-codemirror';
import CheckIcon from 'mdi-material-ui/Check';
import CloseIcon from 'mdi-material-ui/Close';
import ContentCopyIcon from 'mdi-material-ui/ContentCopy';
import FileTreeIcon from 'mdi-material-ui/FileTree';
import FormatAlignLeftIcon from 'mdi-material-ui/FormatAlignLeft';
import VariableBoxIcon from 'mdi-material-ui/VariableBox';
import type { ReactElement, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { ParseQueryResponse, PrometheusDatasourceSelector } from '../model';
import { replacePromBuiltinVariables } from '../plugins/prometheus-time-series-query/replace-prom-builtin-variables';
import { formatNode } from './promql/format';
import { useFormatQuery, useParseQuery } from './query';
import TreeNode from './TreeNode';

const treeViewStr = 'Tree View';
const treeViewOpenStr = 'Open ' + treeViewStr;
const treeViewCloseStr = 'Close ' + treeViewStr;
const formatStr = 'Format expression';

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

type QueryView = 'interpolated' | 'tree';

const resolvedQueryShowStr = 'Show resolved query';
const resolvedQueryHideStr = 'Hide resolved query';
const resolvedQueryCopyStr = 'Copy resolved query';
const COPIED_FEEDBACK_MS = 1500;

function CopyQueryButton({ query }: { query: string }): ReactElement {
  const [isCopied, setCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) return;
    const timeout = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    return (): void => clearTimeout(timeout);
  }, [isCopied]);

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(query);
      setCopied(true);
    } catch {
      // Clipboard unavailable (insecure context, permission denied): the query stays selectable
    }
  };

  return (
    <Tooltip title={isCopied ? 'Copied' : resolvedQueryCopyStr}>
      <IconButton aria-label={resolvedQueryCopyStr} onClick={handleCopy} size="small">
        {isCopied ? <CheckIcon sx={{ fontSize: '18px' }} /> : <ContentCopyIcon sx={{ fontSize: '18px' }} />}
      </IconButton>
    </Tooltip>
  );
}

function TreeViewContent({
  parseQuery,
  datasource,
}: {
  parseQuery: ParseQueryResult;
  datasource: PrometheusDatasourceSelector;
}): ReactElement {
  const theme = useTheme();
  const { data: parseQueryResponse, isPending, error } = parseQuery;
  if (error) {
    return (
      <ErrorAlert
        error={{
          name: `${treeViewStr} not available`,
          message: error.message,
        }}
      />
    );
  }
  return (
    <Box
      sx={{
        padding: `${theme.spacing(1.5)} ${theme.spacing(1.5)} 0 ${theme.spacing(1.5)}`, // let paddingBottom at 0 because nodes have margin-bottom
        overflowX: 'auto',
        backgroundColor: theme.palette.background.default,
      }}
    >
      {isPending && <CircularProgress />}
      {!isPending && parseQueryResponse?.data && (
        <TreeNode node={parseQueryResponse.data} reverse={false} childIdx={0} datasource={datasource} />
      )}
    </Box>
  );
}

interface QueryViewPanelProps {
  view: QueryView;
  onClose: () => void;
  interpolatedQuery: string;
  highlightedQuery: ReactNode;
  parseQuery: ParseQueryResult;
  datasource: PrometheusDatasourceSelector;
}

/**
 * Single panel below the editor, showing either the resolved query or the tree view.
 */
function QueryViewPanel({
  view,
  onClose,
  interpolatedQuery,
  highlightedQuery,
  parseQuery,
  datasource,
}: QueryViewPanelProps): ReactElement {
  const theme = useTheme();
  const closeStr = view === 'interpolated' ? resolvedQueryHideStr : treeViewCloseStr;
  return (
    <Box sx={{ position: 'relative', border: `1px solid ${theme.palette.divider}`, borderTop: 'none' }}>
      <Stack direction="row" sx={{ position: 'absolute', top: '5px', right: '5px', zIndex: 1 }}>
        {view === 'interpolated' && <CopyQueryButton query={interpolatedQuery} />}
        <Tooltip title={closeStr}>
          <IconButton aria-label={closeStr} onClick={onClose} size="small">
            <CloseIcon sx={{ fontSize: '18px' }} />
          </IconButton>
        </Tooltip>
      </Stack>
      {view === 'interpolated' ? (
        <Box
          data-testid="interpolated-query"
          sx={{
            paddingX: 1.5,
            paddingY: 1,
            paddingRight: '80px', // offset for the copy and close buttons
            backgroundColor:
              theme.palette.mode === 'dark' ? theme.palette.background.default : theme.palette.background.code,
          }}
        >
          <Box
            sx={{
              display: 'inline-block',
              fontFamily: '"DejaVu Sans Mono", monospace',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {highlightedQuery ?? interpolatedQuery}
          </Box>
        </Box>
      ) : (
        <TreeViewContent parseQuery={parseQuery} datasource={datasource} />
      )}
    </Box>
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
  const [openedView, setOpenedView] = useState<QueryView | undefined>(undefined);
  const readOnly = isReadOnly ?? false;

  // The query editors only update `value` on blur, to avoid re-running the panel preview on each keystroke.
  // The interpolated query and the tree view follow the text being edited instead, resynced when `value` changes.
  const [editedValue, setEditedValue] = useState(value);
  const [lastSyncedValue, setLastSyncedValue] = useState(value);
  if (value !== lastSyncedValue) {
    setLastSyncedValue(value);
    setEditedValue(value);
  }

  const codeMirrorRef = useRef<ReactCodeMirrorRef>(null);
  const formatQuery = useFormatQuery(datasource);

  const handleChange: ReactCodeMirrorProps['onChange'] = (newValue, viewUpdate) => {
    formatQuery.reset();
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
  const parseQuery = useParseQuery(debouncedQueryExpr ?? '', datasource, !!openedView && !!debouncedQueryExpr);

  const toggleView = (view: QueryView): void => {
    setOpenedView(openedView === view ? undefined : view);
  };
  const isTreeViewVisible = openedView === 'tree';
  const isResolvedQueryVisible = openedView === 'interpolated';

  const handleFormat = (): void => {
    const expr = codeMirrorRef.current?.view?.state.doc.toString();
    if (!expr) return;

    formatQuery.mutate(expr, {
      onSuccess: (formatted) => {
        const view = codeMirrorRef.current?.view;
        // Don't overwrite what has been typed in the meantime
        if (!view || view.state.doc.toString() !== expr) return;

        // Edit the document like the user would do, so that onChange is called and the formatting can be undone.
        // The focus is needed too: some of the parents only save the query on blur.
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: formatted } });
        view.focus();
      },
    });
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
        ref={codeMirrorRef}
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
              paddingRight: '104px', // offset for the format, interpolated query and tree view buttons
            },
          }),
        ]}
        placeholder="Example: sum(rate(http_requests_total[5m]))"
      />
      {editedQueryExpr && (
        <>
          {!readOnly && (
            <Tooltip title={formatStr}>
              <IconButton
                aria-label={formatStr}
                onClick={handleFormat}
                loading={formatQuery.isPending}
                sx={{ position: 'absolute', right: '69px', top: '5px' }}
                size="small"
              >
                <FormatAlignLeftIcon sx={{ fontSize: '18px' }} />
              </IconButton>
            </Tooltip>
          )}
          {formatQuery.error && (
            <ErrorAlert error={{ name: 'Expression not formatted', message: formatQuery.error.message }} />
          )}
          <Tooltip title={isResolvedQueryVisible ? resolvedQueryHideStr : resolvedQueryShowStr}>
            <IconButton
              aria-label={isResolvedQueryVisible ? resolvedQueryHideStr : resolvedQueryShowStr}
              aria-pressed={isResolvedQueryVisible}
              onClick={() => toggleView('interpolated')}
              sx={{ position: 'absolute', right: '37px', top: '5px' }}
              size="small"
              color={isResolvedQueryVisible ? 'primary' : 'default'}
            >
              <VariableBoxIcon sx={{ fontSize: '18px' }} />
            </IconButton>
          </Tooltip>
          <Tooltip title={isTreeViewVisible ? treeViewCloseStr : treeViewOpenStr}>
            <IconButton
              aria-label={isTreeViewVisible ? treeViewCloseStr : treeViewOpenStr}
              aria-pressed={isTreeViewVisible}
              onClick={() => toggleView('tree')}
              sx={{ position: 'absolute', right: '5px', top: '5px' }}
              size="small"
              color={isTreeViewVisible ? 'primary' : 'default'}
              key="tree-view-button"
            >
              <FileTreeIcon sx={{ fontSize: '18px' }} />
            </IconButton>
          </Tooltip>
          {openedView && (
            <QueryViewPanel
              view={openedView}
              onClose={() => setOpenedView(undefined)}
              interpolatedQuery={editedQueryExpr}
              highlightedQuery={isParseUpToDate ? getHighlightedQuery(parseQuery) : undefined}
              parseQuery={parseQuery}
              datasource={datasource}
            />
          )}
        </>
      )}
    </Stack>
  );
}
