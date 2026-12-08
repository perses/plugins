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

// This component only depends on the data model of Perses: it works for the logs of any datasource, the explorer
// showing it telling how to filter on a value or a pattern.
import { Box, IconButton, LinearProgress, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import type { LogEntry } from '@perses-dev/spec';
import ChartBarIcon from 'mdi-material-ui/ChartBar';
import ChevronDownIcon from 'mdi-material-ui/ChevronDown';
import ChevronRightIcon from 'mdi-material-ui/ChevronRight';
import MagnifyMinusIcon from 'mdi-material-ui/MagnifyMinusOutline';
import MagnifyPlusIcon from 'mdi-material-ui/MagnifyPlusOutline';
import type { ReactElement, ReactNode } from 'react';
import { useMemo, useState } from 'react';

import type { FieldSummary } from './log-fields';
import { summarizeFields } from './log-fields';
import type { LogPattern } from './log-patterns';
import { findPatterns, WILDCARD } from './log-patterns';

type InsightsTab = 'fields' | 'patterns';
// Fields unfolded at first: the ones with few values, which are the most telling.
const UNFOLDED_FIELDS = 3;
const MONOSPACE = 'Monaco, Menlo, "Ubuntu Mono", monospace';

export interface LogInsightsProps {
  /** The logs to summarize: the ones the query returned. */
  entries: LogEntry[];
  /** Keeps (`include`) or leaves out the logs with a value of a field. Without it, values can not be filtered. */
  onFieldFilter?: (field: string, value: string, include: boolean) => void;
  /** Keeps (`include`) or leaves out the logs of a pattern. Without it, patterns can not be filtered. */
  onPatternFilter?: (pattern: LogPattern, include: boolean) => void;
  /** Splits the volume of the logs by the values of a field. */
  onGroupBy?: (field: string) => void;
  height: number;
}

function percent(count: number, total: number): string {
  if (total === 0) return '0%';
  const share = (count / total) * 100;
  return `${share < 1 ? share.toFixed(1) : Math.round(share)}%`;
}

interface FilterButtonsProps {
  label: string;
  onFilter: ((include: boolean) => void) | undefined;
}

function FilterButtons({ label, onFilter }: FilterButtonsProps): ReactElement | null {
  if (!onFilter) return null;
  return (
    <Stack direction="row" flexShrink={0}>
      <Tooltip title="Filter for">
        <IconButton size="small" aria-label={`Filter for ${label}`} onClick={() => onFilter(true)}>
          <MagnifyPlusIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title="Filter out">
        <IconButton size="small" aria-label={`Filter out ${label}`} onClick={() => onFilter(false)}>
          <MagnifyMinusIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

interface ShareRowProps {
  label: ReactNode;
  count: number;
  total: number;
  actions: ReactNode;
}

function ShareRow({ label, count, total, actions }: ShareRowProps): ReactElement {
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 0.25 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {label}
        <LinearProgress
          variant="determinate"
          value={total === 0 ? 0 : (count / total) * 100}
          sx={{ height: 4, borderRadius: 2, mt: 0.25 }}
        />
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ width: 48, textAlign: 'right', flexShrink: 0 }}>
        {percent(count, total)}
      </Typography>
      {actions}
    </Stack>
  );
}

interface FieldRowProps {
  field: FieldSummary;
  total: number;
  isUnfolded: boolean;
  onToggle: () => void;
  onFieldFilter: LogInsightsProps['onFieldFilter'];
  onGroupBy: LogInsightsProps['onGroupBy'];
}

function FieldRow({ field, total, isUnfolded, onToggle, onFieldFilter, onGroupBy }: FieldRowProps): ReactElement {
  return (
    <Box sx={{ borderBottom: 1, borderColor: 'divider', py: 0.5 }}>
      <Stack direction="row" alignItems="center">
        <IconButton
          size="small"
          aria-label={`${isUnfolded ? 'Hide' : 'Show'} the values of ${field.name}`}
          onClick={onToggle}
        >
          {isUnfolded ? <ChevronDownIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
        </IconButton>
        <Typography variant="body2" sx={{ flex: 1, fontWeight: 500, overflowWrap: 'anywhere' }}>
          {field.name}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ mx: 1 }}>
          {field.distinct} {field.distinct === 1 ? 'value' : 'values'}
        </Typography>
        {onGroupBy ? (
          <Tooltip title="Split the volume by this field">
            <IconButton
              size="small"
              aria-label={`Split the volume by ${field.name}`}
              onClick={() => onGroupBy(field.name)}
            >
              <ChartBarIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        ) : null}
      </Stack>
      {isUnfolded ? (
        <Box sx={{ pl: 4 }}>
          {field.values.map(({ value, count }) => (
            <ShareRow
              key={value}
              label={
                <Typography variant="body2" noWrap title={value}>
                  {value}
                </Typography>
              }
              count={count}
              total={total}
              actions={
                <FilterButtons
                  label={`${field.name} = ${value}`}
                  onFilter={onFieldFilter && ((include): void => onFieldFilter(field.name, value, include))}
                />
              }
            />
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

function FieldList(props: Omit<LogInsightsProps, 'height' | 'onPatternFilter'>): ReactElement {
  const { entries, onFieldFilter, onGroupBy } = props;
  const fields = useMemo(() => summarizeFields(entries), [entries]);
  // The fields unfolded or folded by hand: the other ones follow the default.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  return (
    <Box>
      {fields.map((field, index) => (
        <FieldRow
          key={field.name}
          field={field}
          total={entries.length}
          isUnfolded={toggled[field.name] ?? (index < UNFOLDED_FIELDS && field.distinct > 1)}
          onToggle={() =>
            setToggled((current) => ({
              ...current,
              [field.name]: !(current[field.name] ?? (index < UNFOLDED_FIELDS && field.distinct > 1)),
            }))
          }
          onFieldFilter={onFieldFilter}
          onGroupBy={onGroupBy}
        />
      ))}
    </Box>
  );
}

// Shows the wildcards of a pattern apart from its words.
function PatternText({ pattern }: { pattern: string }): ReactElement {
  // The parts of a pattern are told apart by where they start in it.
  const parts: Array<{ text: string; start: number; isLast: boolean }> = [];
  const pieces = pattern.split(WILDCARD);
  let start = 0;
  for (const [position, text] of pieces.entries()) {
    parts.push({ text, start, isLast: position === pieces.length - 1 });
    start += text.length + WILDCARD.length;
  }
  return (
    <Typography variant="body2" sx={{ fontFamily: MONOSPACE, fontSize: 12, overflowWrap: 'anywhere' }}>
      {parts.map((part) => (
        <span key={part.start}>
          {part.text}
          {part.isLast ? null : (
            <Box component="span" sx={{ color: 'primary.main', fontWeight: 600 }}>
              {WILDCARD}
            </Box>
          )}
        </span>
      ))}
    </Typography>
  );
}

function PatternList({
  entries,
  onPatternFilter,
}: Pick<LogInsightsProps, 'entries' | 'onPatternFilter'>): ReactElement {
  const patterns = useMemo(() => findPatterns(entries.map((entry) => entry.line)), [entries]);
  return (
    <Box>
      {patterns.map((pattern) => (
        <Box key={pattern.pattern} sx={{ borderBottom: 1, borderColor: 'divider', py: 0.5 }}>
          <ShareRow
            label={<PatternText pattern={pattern.pattern} />}
            count={pattern.count}
            total={entries.length}
            actions={
              <FilterButtons
                label={`the pattern ${pattern.pattern}`}
                onFilter={onPatternFilter && ((include): void => onPatternFilter(pattern, include))}
              />
            }
          />
          <Typography variant="caption" color="text.secondary">
            {pattern.count} {pattern.count === 1 ? 'log' : 'logs'}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

/**
 * LogInsights summarizes logs: the values of their fields, the most frequent first, and the patterns of their lines.
 * A value or a pattern can be kept or left out, and the volume of the logs split by a field, as the explorer showing
 * the logs implements it.
 */
export function LogInsights(props: LogInsightsProps): ReactElement {
  const { entries, height } = props;
  const [tab, setTab] = useState<InsightsTab>('fields');
  return (
    <Stack sx={{ height, border: 1, borderColor: 'divider', borderRadius: 1 }}>
      <Tabs value={tab} onChange={(_event, next: InsightsTab) => setTab(next)} variant="fullWidth">
        <Tab value="fields" label="Fields" />
        <Tab value="patterns" label="Patterns" />
      </Tabs>
      <Typography variant="caption" color="text.secondary" sx={{ px: 1.5, py: 0.5 }}>
        {entries.length === 0
          ? 'No logs to summarize.'
          : `Among the ${entries.length} ${entries.length === 1 ? 'log' : 'logs'} of the query.`}
      </Typography>
      <Box sx={{ flex: 1, overflowY: 'auto', px: 1 }}>
        {tab === 'fields' ? <FieldList {...props} /> : <PatternList {...props} />}
      </Box>
    </Stack>
  );
}
