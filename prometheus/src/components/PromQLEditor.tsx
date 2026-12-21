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
import type { ReactCodeMirrorProps, ReactCodeMirrorRef } from '@uiw/react-codemirror';
import CodeMirror from '@uiw/react-codemirror';
import CloseIcon from 'mdi-material-ui/Close';
import FileTreeIcon from 'mdi-material-ui/FileTree';
import FormatAlignLeftIcon from 'mdi-material-ui/FormatAlignLeft';
import type { ReactElement, ReactNode } from 'react';
import { useMemo, useRef, useState } from 'react';

import type { ParseQueryResponse, PrometheusDatasourceSelector } from '../model';
import { replacePromBuiltinVariables } from '../plugins/prometheus-time-series-query/replace-prom-builtin-variables';
import { formatNode } from './promql/format';
import { useFormatQuery, useParseQuery } from './query';
import TreeNode from './TreeNode';

const treeViewStr = 'Tree View';
const treeViewOpenStr = 'Open ' + treeViewStr;
const treeViewCloseStr = 'Close ' + treeViewStr;
const formatStr = 'Format expression';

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
 */
function getHighlightedQuery({ isLoading, data }: ParseQueryResult): ReactNode {
  if (isLoading) {
    return <CircularProgress size="1rem" />;
  }
  if (data?.data) {
    return formatNode(data.data, true);
  }
  return undefined;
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
  ...rest
}: PromQLEditorProps): ReactElement {
  const theme = useTheme();

  const isDarkMode = theme.palette.mode === 'dark';
  const [isTreeViewVisible, setTreeViewVisible] = useState(false);
  const [isInterpolatedQueryVisible, setInterpolatedQueryVisible] = useState(false);
  const readOnly = isReadOnly ?? false;

  const promQLExtension = useMemo(() => {
    return new PromQLExtension().activateLinter(false).setComplete(completeConfig).asExtension();
  }, [completeConfig]);

  let queryExpr = useReplaceVariablesInString(rest.value);
  if (queryExpr && treeViewMetadata) {
    const { minStepMs, intervalMs } = treeViewMetadata;
    queryExpr = replacePromBuiltinVariables(queryExpr, minStepMs, intervalMs);
  }

  // The parsed AST is shared by the tree view and the syntax highlighting of the interpolated query
  const parseQuery = useParseQuery(queryExpr ?? '', datasource, isTreeViewVisible || isInterpolatedQueryVisible);

  const handleShowTreeView = (): void => {
    setTreeViewVisible(!isTreeViewVisible);
  };

  const codeMirrorRef = useRef<ReactCodeMirrorRef>(null);
  const formatQuery = useFormatQuery(datasource);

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
        onChange={(value, viewUpdate) => {
          formatQuery.reset();
          rest.onChange?.(value, viewUpdate);
        }}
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
      {queryExpr && (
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
            <InterpolatedQueryView query={queryExpr} onClose={() => setInterpolatedQueryVisible(false)}>
              {getHighlightedQuery(parseQuery)}
            </InterpolatedQueryView>
          )}
          {isTreeViewVisible && (
            <TreeViewPanel parseQuery={parseQuery} datasource={datasource} onClose={() => setTreeViewVisible(false)} />
          )}
        </>
      )}
    </Stack>
  );
}
