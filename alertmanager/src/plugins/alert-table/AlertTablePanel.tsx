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

import type { SelectChangeEvent, SxProps, Theme } from '@mui/material';
import {
  Box,
  Chip,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  ListItemText,
  Menu,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import { useSnackbar } from '@perses-dev/components';
import type { PanelProps, VariableStateMap } from '@perses-dev/plugin-system';
import {
  parseVariables,
  replaceVariablesInString,
  useAllVariableValues,
  useDatasourceClient,
} from '@perses-dev/plugin-system';
import type { Alert, AlertsData } from '@perses-dev/spec';
import { useQueryClient } from '@tanstack/react-query';
import BellOffIcon from 'mdi-material-ui/BellOff';
import BookOpenIcon from 'mdi-material-ui/BookOpen';
import ChevronDownIcon from 'mdi-material-ui/ChevronDown';
import ChevronRightIcon from 'mdi-material-ui/ChevronRight';
import LinkVariantIcon from 'mdi-material-ui/LinkVariant';
import MagnifyIcon from 'mdi-material-ui/Magnify';
import OpenInNewIcon from 'mdi-material-ui/OpenInNew';
import UnfoldLessHorizontalIcon from 'mdi-material-ui/UnfoldLessHorizontal';
import UnfoldMoreHorizontalIcon from 'mdi-material-ui/UnfoldMoreHorizontal';
import type { ComponentProps, MouseEvent, ReactElement } from 'react';
import { forwardRef, memo, useCallback, useId, useMemo, useState } from 'react';
import type {
  ContextProp,
  ItemProps,
  ScrollerProps,
  TableBodyProps as VirtuosoTableBodyProps,
  TableComponents,
  TableProps as VirtuosoTableProps,
} from 'react-virtuoso';
import { TableVirtuoso } from 'react-virtuoso';

import { SilenceForm } from '../../components/SilenceForm';
import { StatusBadge } from '../../components/StatusBadge';
import type { AlertManagerClient } from '../../model';
import { extractDatasourceSelector } from '../../model';
import type { PostableSilence } from '../../model/api-types';
import type {
  AlertAction,
  AlertLink,
  AlertTableOptions,
  ColumnDefinition,
  ColumnSortMode,
  GroupSummary,
  LabelColorMapping,
  ResolvedAlertLink,
} from './alert-table-model';
import {
  ALL_ALERT_ACTIONS,
  deduplicateAlerts,
  extractLabelKeys,
  getGroupKey,
  getGroupSummary,
  isSafeUrl,
  resolveAlertLinks,
  selectLabelKeys,
  stripAlertLinkPlaceholders,
} from './alert-table-model';
import type { AlertGroup, AlertTableRow, KeyedAlert } from './alert-table-rows';
import { buildAlertTableRows, buildKeyedAlerts } from './alert-table-rows';
import type { SortState } from './alert-table-sorting';
import {
  compareAlertsByColumn,
  compareGroupsByColumn,
  SORT_COL_ALERTNAME,
  SORT_COL_STATUS,
} from './alert-table-sorting';
import { AlertDetailsCell } from './AlertDetailsCell';
import { getLabelColor, getSafeContrastText, getSeverityWeight } from './label-colors';

export type AlertTablePanelProps = PanelProps<AlertTableOptions, AlertsData>;

const MAX_VISIBLE_SUMMARY_VALUES = 2;

const STATUS_DISPLAY_ORDER = ['firing', 'pending', 'suppressed', 'inactive', 'resolved'];

interface StatusDisplayConfig {
  label: string;
  dotColor: string;
  textColor: string;
  fontWeight: number;
}

function getStatusDisplayConfig(status: string): StatusDisplayConfig {
  switch (status) {
    case 'firing':
      return { label: 'firing', dotColor: 'error.main', textColor: 'text.primary', fontWeight: 500 };
    case 'suppressed':
      return { label: 'silenced', dotColor: 'warning.main', textColor: 'text.secondary', fontWeight: 400 };
    case 'pending':
      return { label: 'pending', dotColor: 'text.secondary', textColor: 'text.primary', fontWeight: 400 };
    case 'resolved':
      return { label: 'resolved', dotColor: 'success.main', textColor: 'text.secondary', fontWeight: 400 };
    default:
      return { label: status, dotColor: 'text.secondary', textColor: 'text.secondary', fontWeight: 400 };
  }
}

function GroupStatusSummary({ summary }: { summary: GroupSummary }): ReactElement | null {
  const rawCounts = summary.labelCounts?.[SORT_COL_STATUS];
  const fallbackCounts: Array<[string, number]> = [
    ['firing', summary.firing],
    ['pending', summary.pending],
    ['suppressed', summary.suppressed],
  ];
  const entries: Array<[string, number]> = (rawCounts ? Object.entries(rawCounts) : fallbackCounts).filter(
    ([, count]) => count > 0,
  );

  if (entries.length === 0) {
    return null;
  }

  entries.sort(([statusA], [statusB]) => {
    const idxA = STATUS_DISPLAY_ORDER.indexOf(statusA);
    const idxB = STATUS_DISPLAY_ORDER.indexOf(statusB);
    const weightA = idxA === -1 ? STATUS_DISPLAY_ORDER.length : idxA;
    const weightB = idxB === -1 ? STATUS_DISPLAY_ORDER.length : idxB;
    if (weightA !== weightB) return weightA - weightB;
    return statusA.localeCompare(statusB);
  });

  const tooltipBreakdown = entries
    .map(([status, count]) => `${count} ${getStatusDisplayConfig(status).label}`)
    .join(', ');
  const tooltipTitle = `${summary.total} alert${summary.total === 1 ? '' : 's'}: ${tooltipBreakdown}`;

  return (
    <Tooltip title={tooltipTitle}>
      <Stack spacing={0.25} sx={{ minWidth: 0 }}>
        {entries.map(([status, count]) => {
          const config = getStatusDisplayConfig(status);
          return (
            <Stack key={status} direction="row" spacing={0.75} alignItems="center">
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  bgcolor: config.dotColor,
                  flexShrink: 0,
                }}
              />
              <Typography
                variant="body1"
                color={config.textColor}
                fontWeight={config.fontWeight}
                noWrap
                sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.35 }}
              >
                {count} {config.label}
              </Typography>
            </Stack>
          );
        })}
      </Stack>
    </Tooltip>
  );
}

function sortSummaryEntries(counts: Record<string, number>, mode?: LabelColorMapping['mode']): Array<[string, number]> {
  return Object.entries(counts).toSorted(([valA, countA], [valB, countB]) => {
    if (mode === 'severity') {
      const weightDiff = getSeverityWeight(valA) - getSeverityWeight(valB);
      if (weightDiff !== 0) return weightDiff;
    }
    if (countB !== countA) return countB - countA;
    return valA.localeCompare(valB);
  });
}

function LabelValueSummary({
  summary,
  mapping,
  showKey = false,
}: {
  summary: GroupSummary;
  mapping: LabelColorMapping;
  showKey?: boolean;
}): ReactElement | null {
  const counts = summary.labelCounts?.[mapping.labelKey];
  if (!counts || Object.keys(counts).length === 0) {
    return null;
  }

  const entries = sortSummaryEntries(counts, mapping.mode);
  const covered = entries.reduce((acc, [, count]) => acc + count, 0);
  const isUniform = entries.length === 1 && covered === summary.total;
  const visible = entries.slice(0, MAX_VISIBLE_SUMMARY_VALUES);
  const overflow = entries.length - visible.length;
  const formattedEntries = entries
    .map(([value, count]) => {
      const displayValue = value || '(empty)';
      return isUniform ? displayValue : `${displayValue} ×${count}`;
    })
    .join(', ');
  const tooltipText = showKey ? `${mapping.labelKey}: ${formattedEntries}` : formattedEntries;

  return (
    <Tooltip title={tooltipText}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ minWidth: 0 }}>
        {showKey && (
          <Typography variant="body1" color="text.secondary" noWrap>
            {mapping.labelKey}:
          </Typography>
        )}
        {visible.map(([value, count]) => {
          const bgColor = getLabelColor(value, mapping);
          const displayValue = value || '(empty)';
          const showCount = !isUniform && (count > 1 || covered < summary.total);
          return (
            <Stack key={value} direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  bgcolor: bgColor,
                  border: '1px solid',
                  borderColor: 'divider',
                  flexShrink: 0,
                }}
              />
              <Typography variant="body1" color="text.primary" noWrap>
                {displayValue}
                {showCount && (
                  <Box component="span" sx={{ color: 'text.secondary', ml: 0.35, fontVariantNumeric: 'tabular-nums' }}>
                    ×{count}
                  </Box>
                )}
              </Typography>
            </Stack>
          );
        })}
        {overflow > 0 && (
          <Typography variant="body1" color="text.secondary" noWrap>
            +{overflow}
          </Typography>
        )}
      </Stack>
    </Tooltip>
  );
}

function UnmappedColumnSummary({
  counts,
  total,
}: {
  counts: Record<string, number>;
  total: number;
}): ReactElement | null {
  const entries = sortSummaryEntries(counts);
  const firstEntry = entries[0];
  if (!firstEntry) {
    return null;
  }

  const covered = entries.reduce((acc, [, count]) => acc + count, 0);
  const isUniform = entries.length === 1 && covered === total;
  const tooltipText = entries
    .map(([value, count]) => {
      const displayValue = value || '(empty)';
      return isUniform ? displayValue : `${displayValue} ×${count}`;
    })
    .join(', ');

  let displayText: string;
  if (isUniform) {
    displayText = firstEntry[0] || '(empty)';
  } else if (entries.length <= MAX_VISIBLE_SUMMARY_VALUES) {
    displayText = entries
      .map(([value, count]) => {
        const displayValue = value || '(empty)';
        return count > 1 || covered < total ? `${displayValue} ×${count}` : displayValue;
      })
      .join(', ');
  } else {
    displayText = `${entries.length} values`;
  }

  return (
    <Tooltip title={tooltipText}>
      <Typography variant="body1" color="text.secondary" noWrap>
        {displayText}
      </Typography>
    </Tooltip>
  );
}

function GroupLabel({ groupBy, sampleAlert }: { groupBy: string[]; sampleAlert: Alert | undefined }): ReactElement {
  if (groupBy.length === 1 && groupBy[0] === 'alertname') {
    const value = sampleAlert?.labels.alertname ?? '';
    return (
      <Typography variant="body1" fontWeight={600} color="text.primary" sx={{ overflowWrap: 'anywhere' }}>
        {value || '(empty)'}
      </Typography>
    );
  }

  return (
    <Typography variant="body1" sx={{ overflowWrap: 'anywhere' }}>
      {groupBy.map((key, idx) => {
        const value = sampleAlert?.labels[key] ?? '';
        return (
          <Box component="span" key={key}>
            {idx > 0 && (
              <Box component="span" aria-hidden="true" sx={{ color: 'text.disabled', mx: 0.5 }}>
                {' · '}
              </Box>
            )}
            <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>
              {key}:{' '}
            </Box>
            <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
              {value || '(empty)'}
            </Box>
          </Box>
        );
      })}
    </Typography>
  );
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('a, button, [role="menu"], [role="menuitem"]'));
}

function shouldIgnoreRowClick(event: MouseEvent<HTMLTableRowElement>): boolean {
  if (isInteractiveTarget(event.target)) return true;
  return typeof window !== 'undefined' && Boolean(window.getSelection()?.toString());
}

function AlertStatusCell({
  alert,
  grouped,
  detailsOpen,
  onToggleDetails,
}: {
  alert: Alert;
  grouped: boolean;
  detailsOpen: boolean;
  onToggleDetails: () => void;
}): ReactElement {
  return (
    <TableCell sx={grouped ? { pl: 4 } : undefined}>
      <Stack direction="row" spacing={0.5} alignItems="center">
        <IconButton
          size="small"
          aria-label={detailsOpen ? `Collapse ${alert.name} details` : `Expand ${alert.name} details`}
          aria-expanded={detailsOpen}
          onClick={(event) => {
            event.stopPropagation();
            onToggleDetails();
          }}
          sx={{ p: 0.25, flexShrink: 0 }}
        >
          {detailsOpen ? (
            <ChevronDownIcon fontSize="small" color="action" />
          ) : (
            <ChevronRightIcon fontSize="small" color="action" />
          )}
        </IconButton>
        <StatusBadge status={alert.suppressed ? 'suppressed' : alert.state} variant="alert" />
      </Stack>
    </TableCell>
  );
}

function AlertLinksMenuButton({ links }: { links: ResolvedAlertLink[] }): ReactElement | null {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  // Mount the menu on first use only: every alert row has this button, and a closed MUI Menu still costs a render.
  const [menuMounted, setMenuMounted] = useState(false);
  const open = Boolean(anchorEl && anchorEl.isConnected && links.length > 0);

  if (links.length === 0) return null;

  const handleOpen = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
    setMenuMounted(true);
    setAnchorEl(event.currentTarget);
  };

  const handleClose = (): void => {
    setAnchorEl(null);
  };

  return (
    <>
      <Tooltip title="Alert links">
        <IconButton
          size="small"
          aria-label="Alert links"
          aria-haspopup="menu"
          aria-expanded={open ? 'true' : undefined}
          onClick={handleOpen}
        >
          <LinkVariantIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      {menuMounted && (
        <Menu
          anchorEl={anchorEl}
          open={open}
          onClose={handleClose}
          onClick={(event) => event.stopPropagation()}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ paper: { sx: { maxWidth: 360 } } }}
        >
          {links.map((resolved) => (
            <MenuItem
              key={resolved.url}
              component="a"
              href={resolved.url}
              target={resolved.openNewTab ? '_blank' : undefined}
              rel={resolved.openNewTab ? 'noopener noreferrer' : undefined}
              onClick={handleClose}
              sx={{ gap: 1.5 }}
            >
              <ListItemText primary={resolved.name} slotProps={{ primary: { noWrap: true, title: resolved.name } }} />
              {resolved.openNewTab && <OpenInNewIcon fontSize="small" color="action" />}
            </MenuItem>
          ))}
        </Menu>
      )}
    </>
  );
}

function AlertColumnCell({
  value,
  mapping,
}: {
  value: string | undefined;
  mapping: LabelColorMapping | undefined;
}): ReactElement {
  const theme = useTheme();

  if (value !== undefined && mapping) {
    const bgColor = getLabelColor(value, mapping);
    return (
      <TableCell>
        <Chip
          label={value}
          size="small"
          sx={{
            backgroundColor: bgColor,
            color: getSafeContrastText(bgColor, theme.palette.getContrastText),
            fontWeight: 500,
          }}
        />
      </TableCell>
    );
  }

  return <TableCell sx={{ overflowWrap: 'anywhere' }}>{value ?? ''}</TableCell>;
}

function AlertLabelsCell({
  labels,
  columnKeySet,
  visibleLabels,
  hiddenLabelSet,
  groupBySet,
  mappingsByKey,
}: {
  labels: Record<string, string>;
  columnKeySet: Set<string>;
  visibleLabels: string[];
  hiddenLabelSet: Set<string>;
  groupBySet: Set<string>;
  mappingsByKey: Map<string, LabelColorMapping>;
}): ReactElement {
  const theme = useTheme();
  const labelKeys = selectLabelKeys(
    Object.keys(labels).filter((key) => key !== 'alertname'),
    visibleLabels,
    columnKeySet,
    hiddenLabelSet,
    groupBySet,
  );

  return (
    <TableCell>
      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
        {labelKeys.map((key) => {
          const value = labels[key] ?? '';
          const mapping = mappingsByKey.get(key);
          if (mapping) {
            const bgColor = getLabelColor(value, mapping);
            return (
              <Chip
                key={key}
                label={`${key}=${value}`}
                size="small"
                sx={{
                  backgroundColor: bgColor,
                  color: getSafeContrastText(bgColor, theme.palette.getContrastText),
                  fontWeight: 500,
                }}
              />
            );
          }
          return <Chip key={key} label={`${key}=${value}`} size="small" variant="outlined" />;
        })}
      </Stack>
    </TableCell>
  );
}

function AlertActionsCell({
  alert,
  canSilence,
  runbookUrl,
  sourceUrl,
  resolvedLinks,
  onSilence,
}: {
  alert: Alert;
  canSilence: boolean;
  runbookUrl?: string;
  sourceUrl?: string;
  resolvedLinks: ResolvedAlertLink[];
  onSilence: (alert: Alert) => void;
}): ReactElement {
  return (
    <TableCell>
      <Stack direction="row" spacing={0.5}>
        {canSilence && (
          <Tooltip title="Silence this alert">
            <IconButton
              size="small"
              aria-label="Silence alert"
              onClick={(event) => {
                event.stopPropagation();
                onSilence(alert);
              }}
            >
              <BellOffIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        {runbookUrl && (
          <Tooltip title="View runbook">
            <IconButton
              size="small"
              aria-label="View runbook"
              component="a"
              href={runbookUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
            >
              <BookOpenIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        {sourceUrl && (
          <Tooltip title="View source">
            <IconButton
              size="small"
              aria-label="View source"
              component="a"
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
            >
              <OpenInNewIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        <AlertLinksMenuButton links={resolvedLinks} />
      </Stack>
    </TableCell>
  );
}

function getSafeActionUrl(
  allowedActions: AlertAction[],
  action: AlertAction,
  url: string | undefined,
): string | undefined {
  if (!allowedActions.includes(action) || !url || !isSafeUrl(url)) {
    return undefined;
  }
  return url.trim();
}

/**
 * Values shared by every virtualized row, passed through TableVirtuoso's `context` so that the row components can
 * live at module scope. The row cell components are wrapped in `memo`: react-virtuoso re-renders every mounted row on
 * each scroll event and is not compiled by the React Compiler, so without it each scroll frame re-renders all rows.
 */
interface AlertTableRowContext {
  groupBy: string[];
  groupBySet: Set<string>;
  allowedActions: AlertAction[];
  columnDefs: ColumnDefinition[];
  columnKeySet: Set<string>;
  mappingsByKey: Map<string, LabelColorMapping>;
  runbookAnnotationKey: string;
  showLabels: boolean;
  showActions: boolean;
  visibleLabels: string[];
  hiddenLabelSet: Set<string>;
  links: AlertLink[];
  variableState: VariableStateMap;
  duplicateCounts: Map<Alert, number>;
  showDuplicates: boolean;
  totalColumns: number;
  tableMinWidth: number;
  onToggleGroup: (groupKey: string) => void;
  onToggleDetails: (alertKey: string) => void;
  onToggleRawJson: (alertKey: string) => void;
  onSilence: (alert: Alert) => void;
}

interface AlertActionLinks {
  runbookUrl?: string;
  sourceUrl?: string;
  resolvedLinks: ResolvedAlertLink[];
}

function getAlertActionLinks(alert: Alert, context: AlertTableRowContext): AlertActionLinks {
  const runbookUrl = getSafeActionUrl(
    context.allowedActions,
    'runbook',
    alert.annotations?.[context.runbookAnnotationKey],
  );
  const sourceUrl = getSafeActionUrl(context.allowedActions, 'source', alert.sourceURL);
  const excluded = [runbookUrl, sourceUrl].filter((url): url is string => Boolean(url));
  return {
    runbookUrl,
    sourceUrl,
    resolvedLinks: resolveAlertLinks(context.links, alert, context.variableState, excluded),
  };
}

interface AlertRowCellsProps {
  item: KeyedAlert;
  grouped: boolean;
  detailsOpen: boolean;
  context: AlertTableRowContext;
}

const AlertRowCells = memo(function AlertRowCells({
  item,
  grouped,
  detailsOpen,
  context,
}: AlertRowCellsProps): ReactElement {
  const { alert, key } = item;
  const { runbookUrl, sourceUrl, resolvedLinks } = getAlertActionLinks(alert, context);
  const duplicateCount = context.duplicateCounts.get(alert);

  return (
    <>
      <AlertStatusCell
        alert={alert}
        grouped={grouped}
        detailsOpen={detailsOpen}
        onToggleDetails={() => context.onToggleDetails(key)}
      />
      <TableCell sx={{ overflowWrap: 'anywhere', fontWeight: detailsOpen ? 600 : undefined }}>{alert.name}</TableCell>
      {context.columnDefs.map((col, colIdx) => (
        <AlertColumnCell key={colIdx} value={alert.labels[col.name]} mapping={context.mappingsByKey.get(col.name)} />
      ))}
      {context.showDuplicates && (
        <TableCell>
          {duplicateCount !== undefined && (
            <Chip label={`${duplicateCount}`} size="small" variant="outlined" color="info" />
          )}
        </TableCell>
      )}
      {context.showLabels && (
        <AlertLabelsCell
          labels={alert.labels}
          columnKeySet={context.columnKeySet}
          visibleLabels={context.visibleLabels}
          hiddenLabelSet={context.hiddenLabelSet}
          groupBySet={context.groupBySet}
          mappingsByKey={context.mappingsByKey}
        />
      )}
      {context.showActions && (
        <AlertActionsCell
          alert={alert}
          canSilence={context.allowedActions.includes('silence') && !alert.suppressed}
          runbookUrl={runbookUrl}
          sourceUrl={sourceUrl}
          resolvedLinks={resolvedLinks}
          onSilence={context.onSilence}
        />
      )}
    </>
  );
});

interface AlertDetailsRowCellProps {
  item: KeyedAlert;
  grouped: boolean;
  showRawJson: boolean;
  context: AlertTableRowContext;
}

const AlertDetailsRowCell = memo(function AlertDetailsRowCell({
  item,
  grouped,
  showRawJson,
  context,
}: AlertDetailsRowCellProps): ReactElement {
  const { runbookUrl, sourceUrl, resolvedLinks } = getAlertActionLinks(item.alert, context);
  return (
    <AlertDetailsCell
      alert={item.alert}
      colSpan={context.totalColumns}
      grouped={grouped}
      mappingsByKey={context.mappingsByKey}
      runbookAnnotationKey={context.runbookAnnotationKey}
      sourceUrl={sourceUrl}
      runbookUrl={runbookUrl}
      resolvedLinks={resolvedLinks}
      showRawJson={showRawJson}
      onToggleRawJson={() => context.onToggleRawJson(item.key)}
    />
  );
});

interface AlertGroupCellsProps {
  group: AlertGroup;
  expanded: boolean;
  context: AlertTableRowContext;
}

const AlertGroupCells = memo(function AlertGroupCells({
  group,
  expanded,
  context,
}: AlertGroupCellsProps): ReactElement {
  const { columnDefs, mappingsByKey } = context;
  const groupAriaLabel = group.key || 'Ungrouped';

  return (
    <>
      <TableCell>
        <Stack direction="row" spacing={0.5} alignItems="center">
          <IconButton
            size="small"
            aria-label={expanded ? `Collapse group ${groupAriaLabel}` : `Expand group ${groupAriaLabel}`}
            aria-expanded={expanded}
            onClick={(event) => {
              event.stopPropagation();
              context.onToggleGroup(group.key);
            }}
            sx={{ p: 0.25, flexShrink: 0 }}
          >
            {expanded ? <ChevronDownIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
          </IconButton>
          <GroupStatusSummary summary={group.summary} />
        </Stack>
      </TableCell>
      <TableCell>
        <GroupLabel groupBy={context.groupBy} sampleAlert={group.alerts[0]?.alert} />
      </TableCell>
      {columnDefs.map((col, colIdx) => {
        const counts = group.summary.labelCounts?.[col.name];
        const mapping = mappingsByKey.get(col.name);
        if (counts && mapping) {
          return (
            <TableCell key={colIdx}>
              <LabelValueSummary summary={group.summary} mapping={mapping} />
            </TableCell>
          );
        }
        if (counts) {
          return (
            <TableCell key={colIdx}>
              <UnmappedColumnSummary counts={counts} total={group.summary.total} />
            </TableCell>
          );
        }
        return <TableCell key={colIdx} />;
      })}
      {context.showDuplicates && <TableCell />}
      {context.showLabels && (
        <TableCell>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            {selectLabelKeys(
              [...mappingsByKey.keys()],
              context.visibleLabels,
              context.columnKeySet,
              context.hiddenLabelSet,
              context.groupBySet,
            ).map((key) => {
              const mapping = mappingsByKey.get(key);
              return mapping && <LabelValueSummary key={key} summary={group.summary} mapping={mapping} showKey />;
            })}
          </Stack>
        </TableCell>
      )}
      {context.showActions && <TableCell />}
    </>
  );
});

function renderAlertTableRowCells(_index: number, row: AlertTableRow, context: AlertTableRowContext): ReactElement {
  switch (row.kind) {
    case 'group':
      return <AlertGroupCells group={row.group} expanded={row.expanded} context={context} />;
    case 'alert':
      return <AlertRowCells item={row.item} grouped={row.grouped} detailsOpen={row.detailsOpen} context={context} />;
    case 'details':
      return (
        <AlertDetailsRowCell item={row.item} grouped={row.grouped} showRawJson={row.showRawJson} context={context} />
      );
    case 'empty':
      return (
        <TableCell colSpan={context.totalColumns} align="center" sx={{ py: 4 }}>
          <Typography color="text.secondary">No matching alerts</Typography>
        </TableCell>
      );
  }
}

function toggleSetItem(items: Set<string>, item: string): Set<string> {
  const next = new Set(items);
  if (!next.delete(item)) next.add(item);
  return next;
}

function getAlertTableRowKey(_index: number, row: AlertTableRow): string {
  return row.key;
}

const GROUP_ROW_SX: SxProps<Theme> = {
  cursor: 'pointer',
  bgcolor: 'action.hover',
  '&:hover': { bgcolor: 'action.selected' },
};
const ALERT_ROW_SX: SxProps<Theme> = { cursor: 'pointer' };
const OPEN_ALERT_ROW_SX: SxProps<Theme> = { cursor: 'pointer', '& > td': { borderBottom: 0 } };

type AlertTableVirtuosoRowProps = ItemProps<AlertTableRow> & ContextProp<AlertTableRowContext>;

function AlertTableVirtuosoRow({ item: row, context, ...props }: AlertTableVirtuosoRowProps): ReactElement {
  switch (row.kind) {
    case 'group':
      return <TableRow {...props} sx={GROUP_ROW_SX} onClick={() => context.onToggleGroup(row.group.key)} />;
    case 'alert':
      return (
        <TableRow
          {...props}
          hover
          sx={row.detailsOpen ? OPEN_ALERT_ROW_SX : ALERT_ROW_SX}
          onClick={(event) => {
            if (shouldIgnoreRowClick(event)) return;
            context.onToggleDetails(row.item.key);
          }}
        />
      );
    default:
      return <TableRow {...props} />;
  }
}

const AlertTableScroller = forwardRef<HTMLDivElement, ScrollerProps & ContextProp<AlertTableRowContext>>(
  function AlertTableScroller({ context: _context, ...props }, ref) {
    return <TableContainer {...props} ref={ref} sx={{ scrollbarGutter: 'stable' }} />;
  },
);

function AlertTableElement({
  context,
  ...props
}: VirtuosoTableProps & ContextProp<AlertTableRowContext>): ReactElement {
  return (
    <Table
      {...props}
      size="small"
      stickyHeader
      sx={(theme) => ({
        tableLayout: 'fixed',
        minWidth: context.tableMinWidth,
        '& .MuiTableCell-root:not([colspan])': {
          fontSize: theme.typography.body1.fontSize,
          lineHeight: theme.typography.body1.lineHeight,
          py: 1,
        },
      })}
    />
  );
}

type AlertTableHeadProps = Pick<ComponentProps<'thead'>, 'children' | 'style'> & ContextProp<AlertTableRowContext>;

const AlertTableHead = forwardRef<HTMLTableSectionElement, AlertTableHeadProps>(function AlertTableHead(
  { context: _context, ...props },
  ref,
) {
  return <TableHead {...props} ref={ref} />;
});

const AlertTableBody = forwardRef<HTMLTableSectionElement, VirtuosoTableBodyProps & ContextProp<AlertTableRowContext>>(
  function AlertTableBody({ context: _context, ...props }, ref) {
    return <TableBody {...props} ref={ref} />;
  },
);

const ALERT_TABLE_COMPONENTS: TableComponents<AlertTableRow, AlertTableRowContext> = {
  Scroller: AlertTableScroller,
  Table: AlertTableElement,
  TableHead: AlertTableHead,
  TableBody: AlertTableBody,
  TableRow: AlertTableVirtuosoRow,
};

/**
 * Pixels rendered above and below the viewport, so that rows are ready before they scroll into view. Scrolling runs
 * off the main thread, so the buffer must cover the distance scrolled while the next rows render. Alert rows (chips,
 * action buttons, tooltips) are heavier than the rows of other virtualized Perses lists, and react-virtuoso's default
 * buffer leaves blank space during fast scrolling, especially on slower machines.
 */
const RENDER_AHEAD_PX = 1000;

interface AlertTableHeaderRowProps {
  sortState: SortState | null;
  columnDefs: ColumnDefinition[];
  statusColumnWidth: number;
  alertNameColumnWidth?: string;
  actionsColumnWidth: number;
  hasDuplicates: boolean;
  showLabels: boolean;
  showActionsColumn: boolean;
  onSortClick: (columnName: string, sortMode?: ColumnSortMode) => void;
}

function AlertTableHeaderRow({
  sortState,
  columnDefs,
  statusColumnWidth,
  alertNameColumnWidth,
  actionsColumnWidth,
  hasDuplicates,
  showLabels,
  showActionsColumn,
  onSortClick,
}: AlertTableHeaderRowProps): ReactElement {
  return (
    <TableRow>
      <TableCell
        sx={{ width: statusColumnWidth }}
        sortDirection={sortState?.columnName === SORT_COL_STATUS ? sortState.direction : false}
      >
        <TableSortLabel
          active={sortState?.columnName === SORT_COL_STATUS}
          direction={sortState?.columnName === SORT_COL_STATUS ? sortState.direction : 'asc'}
          onClick={() => onSortClick(SORT_COL_STATUS, 'status')}
        >
          Status
        </TableSortLabel>
      </TableCell>
      <TableCell
        sx={alertNameColumnWidth ? { width: alertNameColumnWidth } : undefined}
        sortDirection={sortState?.columnName === SORT_COL_ALERTNAME ? sortState.direction : false}
      >
        <TableSortLabel
          active={sortState?.columnName === SORT_COL_ALERTNAME}
          direction={sortState?.columnName === SORT_COL_ALERTNAME ? sortState.direction : 'asc'}
          onClick={() => onSortClick(SORT_COL_ALERTNAME, 'alphabetical')}
        >
          Alert Name
        </TableSortLabel>
      </TableCell>
      {columnDefs.map((col, colIdx) => (
        <TableCell key={colIdx} sortDirection={sortState?.columnName === col.name ? sortState.direction : false}>
          {col.enableSorting !== false ? (
            <TableSortLabel
              active={sortState?.columnName === col.name}
              direction={sortState?.columnName === col.name ? sortState.direction : 'asc'}
              onClick={() => onSortClick(col.name, col.sortMode)}
            >
              {col.header ?? col.name}
            </TableSortLabel>
          ) : (
            (col.header ?? col.name)
          )}
        </TableCell>
      ))}
      {hasDuplicates && <TableCell sx={{ width: 100 }}>Duplicates</TableCell>}
      {showLabels && <TableCell sx={columnDefs.length > 0 ? { width: '18%' } : undefined}>Labels</TableCell>}
      {showActionsColumn && <TableCell sx={{ width: actionsColumnWidth }}>Actions</TableCell>}
    </TableRow>
  );
}

/**
 * Alert hierarchical table panel component.
 * Displays alerts grouped by configurable labels with deduplication.
 */
export function AlertTablePanel({ spec, queryResults, contentDimensions }: AlertTablePanelProps): ReactElement {
  const datasourceSelector = useMemo(() => extractDatasourceSelector(queryResults), [queryResults]);
  const { data: amClient } = useDatasourceClient<AlertManagerClient>(datasourceSelector);
  const queryClient = useQueryClient();
  const groupByLabelId = useId();

  const [silenceTarget, setSilenceTarget] = useState<Alert | null>(null);
  const [silenceKey, setSilenceKey] = useState(0);
  const [isCreatingSilence, setIsCreatingSilence] = useState(false);
  const handleSetSilenceTarget = useCallback((alert: Alert) => {
    setSilenceKey((previous) => previous + 1);
    setSilenceTarget(alert);
  }, []);
  const [search, setSearch] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [openDetailsKeys, setOpenDetailsKeys] = useState<Set<string>>(new Set());
  const [rawJsonKeys, setRawJsonKeys] = useState<Set<string>>(new Set());
  const { successSnackbar, exceptionSnackbar } = useSnackbar();

  const handleSilenceSubmit = useCallback(
    async (silence: PostableSilence) => {
      if (!amClient) {
        exceptionSnackbar(new Error('Alertmanager datasource is unavailable'));
        return;
      }
      setIsCreatingSilence(true);
      await amClient
        .createSilence(silence)
        .then(() => {
          setSilenceTarget(null);
          successSnackbar('Silence created successfully');
          queryClient.invalidateQueries({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
          queryClient.invalidateQueries({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
        })
        .catch(exceptionSnackbar)
        .finally(() => setIsCreatingSilence(false));
    },
    [amClient, queryClient, successSnackbar, exceptionSnackbar],
  );

  const silenceInitial = useMemo(() => {
    if (!silenceTarget) return undefined;
    return {
      matchers: Object.entries(silenceTarget.labels).map(([name, value]) => ({
        name,
        value,
        isEqual: true,
        isRegex: false,
      })),
    };
  }, [silenceTarget]);

  const defaultGroupBy = useMemo(() => spec.defaultGroupBy ?? ['alertname'], [spec.defaultGroupBy]);
  const configuredLinks = useMemo(() => spec.links ?? [], [spec.links]);
  const variableNames = useMemo(
    () => [
      ...new Set([
        ...defaultGroupBy.flatMap((entry) => parseVariables(entry)),
        ...configuredLinks.flatMap((link) => [
          ...parseVariables(stripAlertLinkPlaceholders(link.url ?? '')),
          ...parseVariables(stripAlertLinkPlaceholders(link.name ?? '')),
        ]),
      ]),
    ],
    [defaultGroupBy, configuredLinks],
  );
  const variableState = useAllVariableValues(variableNames);

  const resolvedDefaultGroupBy = useMemo(() => {
    const result: string[] = [];
    for (const entry of defaultGroupBy) {
      const vars = parseVariables(entry);
      if (vars.length === 0) {
        result.push(entry);
      } else if (vars.length === 1 && (entry === `$${vars[0]}` || entry === `\${${vars[0]}}`)) {
        const varState = variableState[vars[0] ?? ''];
        if (varState?.value) {
          if (Array.isArray(varState.value)) {
            result.push(...varState.value);
          } else {
            result.push(varState.value);
          }
        }
      } else {
        const resolved = replaceVariablesInString(entry, variableState);
        if (resolved) result.push(resolved);
      }
    }
    return [...new Set(result)];
  }, [defaultGroupBy, variableState]);

  const resolvedDefaultGroupByKey = resolvedDefaultGroupBy.join('\0');
  const [groupBy, setGroupBy] = useState<string[]>(resolvedDefaultGroupBy);

  const [previousDefaultGroupByKey, setPreviousDefaultGroupByKey] = useState(resolvedDefaultGroupByKey);
  if (resolvedDefaultGroupByKey !== previousDefaultGroupByKey) {
    setPreviousDefaultGroupByKey(resolvedDefaultGroupByKey);
    setGroupBy(resolvedDefaultGroupBy);
  }

  const effectiveActions = useMemo<AlertAction[]>(
    () => spec.allowedActions ?? ALL_ALERT_ACTIONS,
    [spec.allowedActions],
  );
  const showActionsColumn = effectiveActions.length > 0 || configuredLinks.length > 0;
  const actionSlotCount = effectiveActions.length + (configuredLinks.length > 0 ? 1 : 0);
  const actionsColumnWidth = Math.max(72, actionSlotCount * 32 + 28);
  const statusColumnWidth = 152;
  const alertNameMinWidth = 190;
  const runbookAnnotationKey = spec.runbookAnnotationKey || 'runbook_url';
  const showLabels = spec.showLabels ?? true;
  const visibleLabels = useMemo(() => [...new Set(spec.visibleLabels ?? [])], [spec.visibleLabels]);
  const hiddenLabelSet = useMemo(() => new Set(spec.hiddenLabels ?? []), [spec.hiddenLabels]);
  const columnDefs = useMemo(() => spec.columns ?? [], [spec.columns]);
  const columnKeySet = useMemo(() => new Set(columnDefs.map((c) => c.name)), [columnDefs]);
  const labelColorMappings = useMemo(() => spec.labelColorMappings ?? [], [spec.labelColorMappings]);
  const labelKeys = useMemo(() => labelColorMappings.map((m) => m.labelKey), [labelColorMappings]);
  const mappingsByKey = useMemo(() => new Map(labelColorMappings.map((m) => [m.labelKey, m])), [labelColorMappings]);

  const allTrackedKeys = useMemo(
    () => [...new Set([...labelKeys, ...columnDefs.map((c) => c.name)])],
    [labelKeys, columnDefs],
  );

  const initialSort = useMemo<SortState | null>(() => {
    const col = columnDefs.find((c) => c.sort && c.enableSorting !== false);
    if (!col?.sort) return null;
    return { columnName: col.name, direction: col.sort, mode: col.sortMode ?? 'alphabetical' };
  }, [columnDefs]);
  const [sortState, setSortState] = useState<SortState | null>(initialSort);

  const handleSortClick = useCallback((columnName: string, sortMode: ColumnSortMode = 'alphabetical'): void => {
    setSortState((prev) => {
      if (prev?.columnName === columnName) {
        return prev.direction === 'asc' ? { ...prev, direction: 'desc' } : null;
      }
      return { columnName, direction: 'asc', mode: sortMode };
    });
  }, []);

  // Flatten all alerts from all query results
  const allAlerts = useMemo(() => {
    return queryResults.flatMap((result) => result.data?.alerts ?? []);
  }, [queryResults]);

  // Deduplicate and assign stable row identities before filtering/sorting
  const dedupConfig = useMemo(() => spec.deduplication ?? { mode: 'fingerprint' as const }, [spec.deduplication]);
  const dedupResult = useMemo(() => deduplicateAlerts(allAlerts, dedupConfig), [allAlerts, dedupConfig]);
  const dedupKeyedAlerts = useMemo(() => buildKeyedAlerts(dedupResult.alerts), [dedupResult.alerts]);
  const duplicateCounts = dedupResult.duplicateCounts;
  const hasDuplicates = duplicateCounts.size > 0;

  // Filter by search term while preserving each alert's stable occurrence key
  const filteredKeyedAlerts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return dedupKeyedAlerts;
    return dedupKeyedAlerts.filter(({ alert: a }) => {
      if (a.state.toLowerCase().includes(term)) return true;
      if (a.suppressed && ('suppressed'.includes(term) || 'silenced'.includes(term))) return true;
      if (Object.values(a.labels).some((v) => v.toLowerCase().includes(term))) return true;
      if (a.annotations && Object.values(a.annotations).some((v) => v.toLowerCase().includes(term))) return true;
      return false;
    });
  }, [dedupKeyedAlerts, search]);

  const alerts = useMemo(() => filteredKeyedAlerts.map((item) => item.alert), [filteredKeyedAlerts]);

  // Extract available label keys for group-by selector
  const availableLabelKeys = useMemo(() => extractLabelKeys(alerts), [alerts]);

  const isGrouped = groupBy.length > 0;
  const groupBySet = useMemo(() => new Set(groupBy), [groupBy]);

  // Group alerts (skip summary computation when rendering flat ungrouped rows)
  const groups = useMemo<AlertGroup[]>(() => {
    if (!isGrouped) {
      return [];
    }

    const groupMap = new Map<string, KeyedAlert[]>();
    for (const item of filteredKeyedAlerts) {
      const key = getGroupKey(item.alert, groupBy);
      const existing = groupMap.get(key) ?? [];
      existing.push(item);
      groupMap.set(key, existing);
    }

    const result: AlertGroup[] = Array.from(groupMap.entries()).map(([key, groupAlerts]) => ({
      key,
      alerts: groupAlerts,
      summary: getGroupSummary(
        groupAlerts.map((item) => item.alert),
        allTrackedKeys,
      ),
    }));

    if (sortState) {
      for (const group of result) {
        group.alerts.sort((a, b) => compareAlertsByColumn(a.alert, b.alert, sortState));
      }
      if (result.length > 1) {
        result.sort((a, b) =>
          compareGroupsByColumn(
            a.summary.labelCounts?.[sortState.columnName],
            b.summary.labelCounts?.[sortState.columnName],
            sortState,
          ),
        );
      }
    }

    return result;
  }, [filteredKeyedAlerts, groupBy, isGrouped, allTrackedKeys, sortState]);

  const ungroupedKeyedAlerts = useMemo(() => {
    if (isGrouped) return [];
    return sortState
      ? filteredKeyedAlerts.toSorted((a, b) => compareAlertsByColumn(a.alert, b.alert, sortState))
      : filteredKeyedAlerts;
  }, [isGrouped, filteredKeyedAlerts, sortState]);

  const groupByKey = groupBy.join('\0');
  const hasData = allAlerts.length > 0;
  const [previousGroupState, setPreviousGroupState] = useState<{
    groupByKey: string;
    hasData: boolean;
  } | null>(null);
  if (
    previousGroupState === null ||
    previousGroupState.groupByKey !== groupByKey ||
    previousGroupState.hasData !== hasData
  ) {
    setPreviousGroupState({ groupByKey, hasData });
    setOpenDetailsKeys(new Set());
    setRawJsonKeys(new Set());
    if (hasData && groups.length === 1) {
      setExpandedGroups(new Set(groups.map((g) => g.key)));
    } else {
      setExpandedGroups(new Set());
    }
  }

  const totalColumns =
    2 + columnDefs.length + (hasDuplicates ? 1 : 0) + (showLabels ? 1 : 0) + (showActionsColumn ? 1 : 0);
  let alertNameColumnWidth: string | undefined;
  if (columnDefs.length > 0) {
    alertNameColumnWidth = showLabels ? '19%' : '30%';
  } else if (showLabels) {
    alertNameColumnWidth = '35%';
  }

  const handleToggleGroup = useCallback((key: string) => {
    setExpandedGroups((prev) => toggleSetItem(prev, key));
  }, []);

  const handleToggleDetails = useCallback((alertKey: string) => {
    setOpenDetailsKeys((prev) => toggleSetItem(prev, alertKey));
    // Details always open with the raw JSON hidden.
    setRawJsonKeys((prev) => (prev.has(alertKey) ? toggleSetItem(prev, alertKey) : prev));
  }, []);

  const handleToggleRawJson = useCallback((alertKey: string) => {
    setRawJsonKeys((prev) => toggleSetItem(prev, alertKey));
  }, []);

  const handleExpandAll = useCallback(() => {
    setExpandedGroups(new Set(groups.map((g) => g.key)));
  }, [groups]);

  const handleCollapseAll = useCallback(() => {
    setExpandedGroups(new Set());
  }, []);

  const tableMinWidth =
    statusColumnWidth +
    alertNameMinWidth +
    columnDefs.length * 100 +
    (hasDuplicates ? 100 : 0) +
    (showLabels ? 180 : 0) +
    (showActionsColumn ? actionsColumnWidth : 0);

  const tableRows = useMemo(
    () =>
      buildAlertTableRows({
        groups: isGrouped ? groups : undefined,
        ungroupedAlerts: ungroupedKeyedAlerts,
        expandedGroupKeys: expandedGroups,
        openDetailsKeys,
        rawJsonKeys,
      }),
    [isGrouped, groups, ungroupedKeyedAlerts, expandedGroups, openDetailsKeys, rawJsonKeys],
  );

  const rowContext = useMemo<AlertTableRowContext>(
    () => ({
      groupBy,
      groupBySet,
      allowedActions: effectiveActions,
      columnDefs,
      columnKeySet,
      mappingsByKey,
      runbookAnnotationKey,
      showLabels,
      showActions: showActionsColumn,
      visibleLabels,
      hiddenLabelSet,
      links: configuredLinks,
      variableState,
      duplicateCounts,
      showDuplicates: hasDuplicates,
      totalColumns,
      tableMinWidth,
      onToggleGroup: handleToggleGroup,
      onToggleDetails: handleToggleDetails,
      onToggleRawJson: handleToggleRawJson,
      onSilence: handleSetSilenceTarget,
    }),
    [
      groupBy,
      groupBySet,
      effectiveActions,
      columnDefs,
      columnKeySet,
      mappingsByKey,
      runbookAnnotationKey,
      showLabels,
      showActionsColumn,
      visibleLabels,
      hiddenLabelSet,
      configuredLinks,
      variableState,
      duplicateCounts,
      hasDuplicates,
      totalColumns,
      tableMinWidth,
      handleToggleGroup,
      handleToggleDetails,
      handleToggleRawJson,
      handleSetSilenceTarget,
    ],
  );

  const renderTableHeader = (): ReactElement => (
    <AlertTableHeaderRow
      sortState={sortState}
      columnDefs={columnDefs}
      statusColumnWidth={statusColumnWidth}
      alertNameColumnWidth={alertNameColumnWidth}
      actionsColumnWidth={actionsColumnWidth}
      hasDuplicates={hasDuplicates}
      showLabels={showLabels}
      showActionsColumn={showActionsColumn}
      onSortClick={handleSortClick}
    />
  );

  const handleGroupByChange = (event: SelectChangeEvent<string[]>): void => {
    const value = event.target.value;
    setGroupBy(typeof value === 'string' ? value.split(',') : value);
  };

  if (allAlerts.length === 0) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: contentDimensions?.height ?? '100%',
        }}
      >
        <Typography>No alerts to display</Typography>
      </Box>
    );
  }

  return (
    <Stack spacing={1} sx={{ height: contentDimensions?.height, overflow: 'hidden' }}>
      <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap sx={{ px: 1, pt: 1 }}>
        <TextField
          size="small"
          placeholder="Search alerts..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 200 }}
          slotProps={{
            htmlInput: { 'aria-label': 'Search alerts' },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <MagnifyIcon fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
        />
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel id={groupByLabelId}>Group by</InputLabel>
          <Select
            labelId={groupByLabelId}
            multiple
            value={groupBy}
            onChange={handleGroupByChange}
            label="Group by"
            renderValue={(selected) => selected.join(', ')}
          >
            {availableLabelKeys.map((key) => (
              <MenuItem key={key} value={key}>
                {key}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>
          {alerts.length} alert{alerts.length !== 1 ? 's' : ''}
          {isGrouped ? ` in ${groups.length} group${groups.length !== 1 ? 's' : ''}` : ''}
        </Typography>
        {isGrouped && (
          <Stack direction="row" spacing={0.5}>
            <Tooltip title="Expand all groups">
              <IconButton size="small" aria-label="Expand all groups" onClick={handleExpandAll}>
                <UnfoldMoreHorizontalIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Collapse all groups">
              <IconButton size="small" aria-label="Collapse all groups" onClick={handleCollapseAll}>
                <UnfoldLessHorizontalIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        )}
      </Stack>
      <TableVirtuoso
        style={{ flex: 1, minHeight: 0 }}
        data={tableRows}
        context={rowContext}
        components={ALERT_TABLE_COMPONENTS}
        computeItemKey={getAlertTableRowKey}
        itemContent={renderAlertTableRowCells}
        increaseViewportBy={RENDER_AHEAD_PX}
        fixedHeaderContent={renderTableHeader}
      />
      <SilenceForm
        key={silenceKey}
        open={!!silenceTarget}
        onClose={() => setSilenceTarget(null)}
        onSubmit={handleSilenceSubmit}
        initialSilence={silenceInitial}
        isSubmitting={isCreatingSilence}
      />
    </Stack>
  );
}
