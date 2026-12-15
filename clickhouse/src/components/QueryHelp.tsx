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

import type { SxProps, Theme } from '@mui/material';
import { Box, Button, Stack, Typography } from '@mui/material';
import type { ReactElement } from 'react';

import type { QueryHelpKind } from './query-help';
import { BUILDER_HELP, MACROS, QUERY_HELP } from './query-help';

const CODE_SX: SxProps<Theme> = {
  margin: 0,
  fontSize: '11px',
  color: 'text.secondary',
  backgroundColor: 'background.default',
  padding: 1,
  borderRadius: 1,
  fontFamily: 'Monaco, Menlo, "Ubuntu Mono", monospace',
  whiteSpace: 'pre-wrap',
  lineHeight: 1.3,
};

const MACRO_WIDTH = Math.max(...MACROS.map(({ macro }) => macro.length));
const MACRO_REFERENCE = MACROS.map(({ macro, description }) => `${macro.padEnd(MACRO_WIDTH)}  ${description}`).join(
  '\n',
);

export interface QueryHelpProps {
  /** What the query is written for: it tells what the query has to return. */
  kind: QueryHelpKind;
  /** True when the query builder writes the query: the examples are statements to write by hand. */
  isBuilder?: boolean;
  /** Replaces the query with an example. Without it, the examples can only be read. */
  onUseExample?: (query: string) => void;
  /** Leaves the macros out, when the help of another query of the editor lists them. */
  hideMacros?: boolean;
}

/**
 * QueryHelp tells what a query has to return, depending on what it is written for, and shows queries to start from.
 */
export function QueryHelp({ kind, isBuilder, onUseExample, hideMacros }: QueryHelpProps): ReactElement {
  const { summary, examples } = QUERY_HELP[kind];

  return (
    <Stack spacing={0.5}>
      <Typography variant="caption" color="text.secondary">
        {(isBuilder ? BUILDER_HELP[kind] : undefined) ?? summary}
      </Typography>
      {isBuilder ? null : (
        <details>
          <Box component="summary" sx={{ cursor: 'pointer', fontSize: '12px', color: 'text.secondary', mb: 1 }}>
            {hideMacros ? 'Examples' : 'Examples and macros'}
          </Box>
          <Stack spacing={1}>
            {examples.map((example) => (
              <Stack key={example.title} spacing={0.5}>
                <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                  <Typography variant="caption" sx={{ fontWeight: 500 }}>
                    {example.title}
                  </Typography>
                  {onUseExample ? (
                    <Button size="small" onClick={() => onUseExample(example.query)} sx={{ flexShrink: 0 }}>
                      Use this query
                    </Button>
                  ) : null}
                </Stack>
                <Box component="pre" sx={CODE_SX}>
                  {example.query}
                </Box>
              </Stack>
            ))}
            {hideMacros ? null : (
              <>
                <Typography variant="caption" sx={{ fontWeight: 500 }}>
                  Macros and variables
                </Typography>
                <Box component="pre" sx={CODE_SX}>
                  {MACRO_REFERENCE}
                </Box>
              </>
            )}
          </Stack>
        </details>
      )}
    </Stack>
  );
}
