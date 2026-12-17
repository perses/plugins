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

import type { SelectChangeEvent } from '@mui/material';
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
import type { MouseEvent, ReactElement } from 'react';
import { useCallback, useId, useMemo, useState } from 'react';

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
  stripAlertLinkPlaceholders,
} from './alert-table-model';
import type { SortState } from './alert-table-sorting';
import {
  compareAlertsByColumn,
  compareGroupsByColumn,
  SORT_COL_ALERTNAME,
  SORT_COL_STATUS,
} from './alert-table-sorting';
import { AlertDetailsRow } from './AlertDetailsRow';
import { getLabelColor, getSafeContrastText } from './label-colors';

export type AlertTablePanelProps = PanelProps<AlertTableOptions, AlertsData>;

interface AlertGroup {
  key: string;
  alerts: Alert[];
  summary: GroupSummary;
}

function GroupSummaryChips({ summary }: { summary: GroupSummary }): ReactElement {
  return (
    <Stack direction="row" spacing={0.5}>
      {summary.firing > 0 && <Chip label={`${summary.firing} firing`} color="error" size="small" />}
      {summary.suppressed > 0 && <Chip label={`${summary.suppressed} silenced`} color="warning" size="small" />}
      {summary.pending > 0 && <Chip label={`${summary.pending} pending`} color="default" size="small" />}
    </Stack>
  );
}

function LabelValueSummaryChips({
  summary,
  mapping,
}: {
  summary: GroupSummary;
  mapping: LabelColorMapping;
}): ReactElement | null {
  const theme = useTheme();
  const counts = summary.labelCounts?.[mapping.labelKey];
  if (!counts || Object.keys(counts).length === 0) {
    return null;
  }

  return (
    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
      {Object.entries(counts)
        .toSorted(([, a], [, b]) => b - a)
        .map(([value, count]) => {
          const bgColor = getLabelColor(value, mapping);
          return (
            <Chip
              key={value}
              label={`${count} ${value}`}
              size="small"
              sx={{
                backgroundColor: bgColor,
                color: getSafeContrastText(bgColor, theme.palette.getContrastText),
                fontWeight: 500,
              }}
            />
          );
        })}
    </Stack>
  );
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('a, button, [role="menu"], [role="menuitem"]'));
}

function AlertLinksMenuButton({ links }: { links: ResolvedAlertLink[] }): ReactElement | null {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl && anchorEl.isConnected && links.length > 0);

  if (links.length === 0) return null;

  const handleOpen = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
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
    </>
  );
}

function AlertRow({
  alert,
  allowedActions,
  columnDefs,
  columnKeySet,
  mappingsByKey,
  runbookAnnotationKey,
  showLabels,
  hiddenLabelSet,
  links,
  variableState,
  onSilence,
  duplicateCount,
  showDuplicates,
}: {
  alert: Alert;
  allowedActions: AlertAction[];
  columnDefs: ColumnDefinition[];
  columnKeySet: Set<string>;
  mappingsByKey: Map<string, LabelColorMapping>;
  runbookAnnotationKey: string;
  showLabels: boolean;
  hiddenLabelSet: Set<string>;
  links: AlertLink[];
  variableState: VariableStateMap;
  onSilence: (alert: Alert) => void;
  duplicateCount?: number;
  showDuplicates: boolean;
}): ReactElement {
  const theme = useTheme();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const runbookAnnotation = alert.annotations?.[runbookAnnotationKey];
  const runbookUrl =
    allowedActions.includes('runbook') && runbookAnnotation && isSafeUrl(runbookAnnotation)
      ? runbookAnnotation.trim()
      : undefined;
  const sourceUrl =
    allowedActions.includes('source') && alert.sourceURL && isSafeUrl(alert.sourceURL)
      ? alert.sourceURL.trim()
      : undefined;
  const showActions = allowedActions.length > 0 || links.length > 0;
  const totalColumns = 2 + columnDefs.length + (showDuplicates ? 1 : 0) + (showLabels ? 1 : 0) + (showActions ? 1 : 0);

  const resolvedLinks = useMemo<ResolvedAlertLink[]>(() => {
    const excluded: string[] = [];
    if (runbookUrl) excluded.push(runbookUrl);
    if (sourceUrl) excluded.push(sourceUrl);
    return resolveAlertLinks(links, alert, variableState, excluded);
  }, [links, alert, variableState, runbookUrl, sourceUrl]);

  const handleToggleDetails = (): void => {
    setDetailsOpen((prev) => !prev);
  };

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>): void => {
    if (isInteractiveTarget(event.target)) return;
    if (typeof window !== 'undefined' && window.getSelection()?.toString()) return;
    handleToggleDetails();
  };

  return (
    <>
      <TableRow
        hover
        sx={{ cursor: 'pointer', ...(detailsOpen && { '& > td': { borderBottom: 0 } }) }}
        onClick={handleRowClick}
      >
        <TableCell sx={{ pl: 4 }}>
          <Stack direction="row" spacing={0.5} alignItems="center">
            <IconButton
              size="small"
              aria-label={detailsOpen ? `Collapse ${alert.name} details` : `Expand ${alert.name} details`}
              aria-expanded={detailsOpen}
              onClick={(event) => {
                event.stopPropagation();
                handleToggleDetails();
              }}
              sx={{ p: 0.25 }}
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
        <TableCell sx={{ overflowWrap: 'anywhere', fontWeight: detailsOpen ? 600 : undefined }}>{alert.name}</TableCell>
        {columnDefs.map((col, colIdx) => {
          const value = alert.labels[col.name];
          const mapping = mappingsByKey.get(col.name);
          if (value !== undefined && mapping) {
            const bgColor = getLabelColor(value, mapping);
            return (
              <TableCell key={colIdx}>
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
          return (
            <TableCell key={colIdx} sx={{ overflowWrap: 'anywhere' }}>
              {value ?? ''}
            </TableCell>
          );
        })}
        {showDuplicates && (
          <TableCell>
            {duplicateCount !== undefined && (
              <Chip label={`${duplicateCount}`} size="small" variant="outlined" color="info" />
            )}
          </TableCell>
        )}
        {showLabels && (
          <TableCell>
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
              {Object.entries(alert.labels)
                .filter(([key]) => key !== 'alertname' && !columnKeySet.has(key) && !hiddenLabelSet.has(key))
                .map(([key, value]) => {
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
        )}
        {showActions && (
          <TableCell>
            <Stack direction="row" spacing={0.5}>
              {allowedActions.includes('silence') && !alert.suppressed && (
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
        )}
      </TableRow>
      {detailsOpen && (
        <AlertDetailsRow
          alert={alert}
          colSpan={totalColumns}
          mappingsByKey={mappingsByKey}
          runbookAnnotationKey={runbookAnnotationKey}
          sourceUrl={sourceUrl}
          runbookUrl={runbookUrl}
          resolvedLinks={resolvedLinks}
        />
      )}
    </>
  );
}

function AlertGroupRow({
  group,
  expanded,
  allowedActions,
  columnDefs,
  columnKeySet,
  labelColorMappings,
  mappingsByKey,
  runbookAnnotationKey,
  showLabels,
  hiddenLabelSet,
  links,
  variableState,
  onToggle,
  onSilence,
  duplicateCounts,
  showDuplicates,
}: {
  group: AlertGroup;
  expanded: boolean;
  allowedActions: AlertAction[];
  columnDefs: ColumnDefinition[];
  columnKeySet: Set<string>;
  labelColorMappings: LabelColorMapping[];
  mappingsByKey: Map<string, LabelColorMapping>;
  runbookAnnotationKey: string;
  showLabels: boolean;
  hiddenLabelSet: Set<string>;
  links: AlertLink[];
  variableState: VariableStateMap;
  onToggle: (groupKey: string) => void;
  onSilence: (alert: Alert) => void;
  duplicateCounts: Map<Alert, number>;
  showDuplicates: boolean;
}): ReactElement {
  const showActions = allowedActions.length > 0 || links.length > 0;
  const groupLabel = group.key || 'Ungrouped';

  const keyedAlerts = useMemo(() => {
    const counts = new Map<string, number>();
    return group.alerts.map((alert) => {
      const baseKey = alert.id || JSON.stringify(alert.labels);
      const occurrence = counts.get(baseKey) ?? 0;
      counts.set(baseKey, occurrence + 1);
      return {
        alert,
        key: occurrence === 0 ? baseKey : `${baseKey}#${occurrence}`,
      };
    });
  }, [group.alerts]);

  return (
    <>
      <TableRow
        sx={{ cursor: 'pointer', bgcolor: 'action.hover', '& > td': { fontWeight: 'bold' } }}
        onClick={() => onToggle(group.key)}
      >
        <TableCell colSpan={2}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <IconButton
              size="small"
              aria-label={expanded ? `Collapse group ${groupLabel}` : `Expand group ${groupLabel}`}
              aria-expanded={expanded}
              onClick={(event) => {
                event.stopPropagation();
                onToggle(group.key);
              }}
              sx={{ p: 0.25 }}
            >
              {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
            </IconButton>
            <Typography variant="body2" fontWeight="bold" sx={{ overflowWrap: 'anywhere' }}>
              {groupLabel}
            </Typography>
            <Chip label={`${group.summary.total}`} size="small" variant="outlined" />
            {!showLabels && <GroupSummaryChips summary={group.summary} />}
          </Stack>
        </TableCell>
        {columnDefs.map((col, colIdx) => {
          const counts = group.summary.labelCounts?.[col.name];
          const mapping = mappingsByKey.get(col.name);
          if (counts && mapping) {
            return (
              <TableCell key={colIdx}>
                <LabelValueSummaryChips summary={group.summary} mapping={mapping} />
              </TableCell>
            );
          }
          if (counts) {
            return (
              <TableCell key={colIdx}>
                <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                  {Object.entries(counts)
                    .toSorted(([, a], [, b]) => b - a)
                    .map(([value, count]) => (
                      <Chip key={value} label={`${count} ${value}`} size="small" variant="outlined" />
                    ))}
                </Stack>
              </TableCell>
            );
          }
          return <TableCell key={colIdx} />;
        })}
        {showDuplicates && <TableCell />}
        {showLabels && (
          <TableCell>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <GroupSummaryChips summary={group.summary} />
              {labelColorMappings
                .filter((mapping) => !columnKeySet.has(mapping.labelKey))
                .map((mapping) => (
                  <LabelValueSummaryChips key={mapping.labelKey} summary={group.summary} mapping={mapping} />
                ))}
            </Stack>
          </TableCell>
        )}
        {showActions && <TableCell />}
      </TableRow>
      {expanded &&
        keyedAlerts.map(({ alert, key }) => (
          <AlertRow
            key={key}
            alert={alert}
            allowedActions={allowedActions}
            columnDefs={columnDefs}
            columnKeySet={columnKeySet}
            mappingsByKey={mappingsByKey}
            runbookAnnotationKey={runbookAnnotationKey}
            showLabels={showLabels}
            hiddenLabelSet={hiddenLabelSet}
            links={links}
            variableState={variableState}
            onSilence={onSilence}
            duplicateCount={duplicateCounts.get(alert)}
            showDuplicates={showDuplicates}
          />
        ))}
    </>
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
    return result;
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
  const statusColumnWidth = 136;
  const alertNameColumnWidth = 190;
  const runbookAnnotationKey = spec.runbookAnnotationKey || 'runbook_url';
  const showLabels = spec.showLabels ?? true;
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

  // Deduplicate
  const dedupConfig = useMemo(() => spec.deduplication ?? { mode: 'fingerprint' as const }, [spec.deduplication]);
  const dedupResult = useMemo(() => deduplicateAlerts(allAlerts, dedupConfig), [allAlerts, dedupConfig]);
  const dedupAlerts = dedupResult.alerts;
  const duplicateCounts = dedupResult.duplicateCounts;
  const hasDuplicates = duplicateCounts.size > 0;

  // Filter by search term
  const alerts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return dedupAlerts;
    return dedupAlerts.filter((a: Alert) => {
      if (a.state.toLowerCase().includes(term)) return true;
      if (a.suppressed && ('suppressed'.includes(term) || 'silenced'.includes(term))) return true;
      if (Object.values(a.labels).some((v) => v.toLowerCase().includes(term))) return true;
      if (a.annotations && Object.values(a.annotations).some((v) => v.toLowerCase().includes(term))) return true;
      return false;
    });
  }, [dedupAlerts, search]);

  // Extract available label keys for group-by selector
  const availableLabelKeys = useMemo(() => extractLabelKeys(alerts), [alerts]);

  // Group alerts
  const groups = useMemo<AlertGroup[]>(() => {
    let result: AlertGroup[];

    if (groupBy.length === 0) {
      result = [{ key: '', alerts: [...alerts], summary: getGroupSummary(alerts, allTrackedKeys) }];
    } else {
      const groupMap = new Map<string, Alert[]>();
      for (const alert of alerts) {
        const key = getGroupKey(alert, groupBy);
        const existing = groupMap.get(key) ?? [];
        existing.push(alert);
        groupMap.set(key, existing);
      }

      result = Array.from(groupMap.entries()).map(([key, groupAlerts]) => ({
        key,
        alerts: groupAlerts,
        summary: getGroupSummary(groupAlerts, allTrackedKeys),
      }));
    }

    if (sortState) {
      for (const group of result) {
        group.alerts.sort((a, b) => compareAlertsByColumn(a, b, sortState));
      }
      result.sort((a, b) =>
        compareGroupsByColumn(
          a.summary.labelCounts?.[sortState.columnName],
          b.summary.labelCounts?.[sortState.columnName],
          sortState,
        ),
      );
    }

    return result;
  }, [alerts, groupBy, allTrackedKeys, sortState]);

  const groupByKey = groupBy.join('\0');
  const hasData = allAlerts.length > 0;
  const [previousGroupState, setPreviousGroupState] = useState<{
    groupByKey: string;
    hasData: boolean;
  } | null>(null);
  if (
    previousGroupState === null ||
    previousGroupState.groupByKey !== groupByKey ||
    (!previousGroupState.hasData && hasData)
  ) {
    setPreviousGroupState({ groupByKey, hasData });
    if (hasData && groups.length === 1) {
      setExpandedGroups(new Set(groups.map((g) => g.key)));
    } else {
      setExpandedGroups(new Set());
    }
  }

  const totalColumns =
    2 + columnDefs.length + (hasDuplicates ? 1 : 0) + (showLabels ? 1 : 0) + (showActionsColumn ? 1 : 0);
  const hasFlexibleColumn = showLabels || columnDefs.length > 0;

  const handleToggleGroup = useCallback((key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    setExpandedGroups(new Set(groups.map((g) => g.key)));
  }, [groups]);

  const handleCollapseAll = useCallback(() => {
    setExpandedGroups(new Set());
  }, []);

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
          {alerts.length} alert{alerts.length !== 1 ? 's' : ''} in {groups.length} group
          {groups.length !== 1 ? 's' : ''}
        </Typography>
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
      </Stack>
      <TableContainer sx={{ flex: 1, minHeight: 0, overflow: 'auto', scrollbarGutter: 'stable' }}>
        <Table
          size="small"
          stickyHeader
          sx={{
            tableLayout: 'fixed',
            minWidth:
              statusColumnWidth +
              alertNameColumnWidth +
              columnDefs.length * 100 +
              (hasDuplicates ? 100 : 0) +
              (showLabels ? 180 : 0) +
              (showActionsColumn ? actionsColumnWidth : 0),
          }}
        >
          <TableHead>
            <TableRow>
              <TableCell
                sx={{ width: statusColumnWidth }}
                sortDirection={sortState?.columnName === SORT_COL_STATUS ? sortState.direction : false}
              >
                <TableSortLabel
                  active={sortState?.columnName === SORT_COL_STATUS}
                  direction={sortState?.columnName === SORT_COL_STATUS ? sortState.direction : 'asc'}
                  onClick={() => handleSortClick(SORT_COL_STATUS, 'status')}
                >
                  Status
                </TableSortLabel>
              </TableCell>
              <TableCell
                sx={hasFlexibleColumn ? { width: alertNameColumnWidth } : undefined}
                sortDirection={sortState?.columnName === SORT_COL_ALERTNAME ? sortState.direction : false}
              >
                <TableSortLabel
                  active={sortState?.columnName === SORT_COL_ALERTNAME}
                  direction={sortState?.columnName === SORT_COL_ALERTNAME ? sortState.direction : 'asc'}
                  onClick={() => handleSortClick(SORT_COL_ALERTNAME, 'alphabetical')}
                >
                  Alert Name
                </TableSortLabel>
              </TableCell>
              {columnDefs.map((col, colIdx) => (
                <TableCell
                  key={colIdx}
                  sortDirection={sortState?.columnName === col.name ? sortState.direction : false}
                >
                  {col.enableSorting !== false ? (
                    <TableSortLabel
                      active={sortState?.columnName === col.name}
                      direction={sortState?.columnName === col.name ? sortState.direction : 'asc'}
                      onClick={() => handleSortClick(col.name, col.sortMode)}
                    >
                      {col.header ?? col.name}
                    </TableSortLabel>
                  ) : (
                    (col.header ?? col.name)
                  )}
                </TableCell>
              ))}
              {hasDuplicates && <TableCell sx={{ width: 100 }}>Duplicates</TableCell>}
              {showLabels && <TableCell sx={columnDefs.length > 0 ? { width: '20%' } : undefined}>Labels</TableCell>}
              {showActionsColumn && <TableCell sx={{ width: actionsColumnWidth }}>Actions</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {alerts.length === 0 ? (
              <TableRow>
                <TableCell colSpan={totalColumns} align="center" sx={{ py: 4 }}>
                  <Typography color="text.secondary">No matching alerts</Typography>
                </TableCell>
              </TableRow>
            ) : (
              groups.map((group) => (
                <AlertGroupRow
                  key={group.key}
                  group={group}
                  expanded={expandedGroups.has(group.key)}
                  allowedActions={effectiveActions}
                  columnDefs={columnDefs}
                  columnKeySet={columnKeySet}
                  labelColorMappings={labelColorMappings}
                  mappingsByKey={mappingsByKey}
                  runbookAnnotationKey={runbookAnnotationKey}
                  showLabels={showLabels}
                  hiddenLabelSet={hiddenLabelSet}
                  links={configuredLinks}
                  variableState={variableState}
                  onToggle={handleToggleGroup}
                  onSilence={handleSetSilenceTarget}
                  duplicateCounts={duplicateCounts}
                  showDuplicates={hasDuplicates}
                />
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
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
