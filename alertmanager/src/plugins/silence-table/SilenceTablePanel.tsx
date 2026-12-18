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

import {
  Box,
  Button,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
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
} from '@mui/material';
import { Dialog, useSnackbar } from '@perses-dev/components';
import type { PanelProps } from '@perses-dev/plugin-system';
import { useDatasourceClient } from '@perses-dev/plugin-system';
import type { Silence, SilencesData, SilenceState } from '@perses-dev/spec';
import { useQueryClient } from '@tanstack/react-query';
import DeleteIcon from 'mdi-material-ui/Delete';
import MagnifyIcon from 'mdi-material-ui/Magnify';
import PlusIcon from 'mdi-material-ui/Plus';
import type { ReactElement } from 'react';
import { useCallback, useId, useMemo, useState } from 'react';

import { MatchersList } from '../../components/MatchersList';
import { SilenceForm } from '../../components/SilenceForm';
import { StatusBadge } from '../../components/StatusBadge';
import type { AlertManagerClient } from '../../model';
import { extractDatasourceSelector } from '../../model';
import type { PostableSilence } from '../../model/api-types';
import type {
  SilenceAction,
  SilenceColumnDefinition,
  SilenceFieldName,
  SilenceTableOptions,
} from './silence-table-model';
import {
  DEFAULT_COLUMN_HEADERS,
  DEFAULT_SILENCE_ACTIONS,
  DEFAULT_SILENCE_COLUMNS,
  getSilenceDuration,
  inferSortMode,
} from './silence-table-model';
import type { SilenceSortState } from './silence-table-sorting';
import { compareSilencesByColumn, getInitialSilenceSort } from './silence-table-sorting';

export type SilenceTablePanelProps = PanelProps<SilenceTableOptions, SilencesData>;

interface KeyedSilence {
  silence: Silence;
  key: string;
}

function buildKeyedSilences(silences: Silence[]): KeyedSilence[] {
  const counts = new Map<string, number>();
  return silences.map((silence) => {
    const baseKey =
      silence.id || `${silence.createdBy}|${silence.startsAt}|${silence.endsAt}|${JSON.stringify(silence.matchers)}`;
    const occurrence = counts.get(baseKey) ?? 0;
    counts.set(baseKey, occurrence + 1);
    return {
      silence,
      key: occurrence === 0 ? baseKey : `${baseKey}#${occurrence}`,
    };
  });
}

function renderSilenceCell(silence: Silence, field: SilenceFieldName): ReactElement {
  switch (field) {
    case 'status':
      return <StatusBadge status={silence.state} variant="silence" />;
    case 'matchers':
      return <MatchersList matchers={silence.matchers} />;
    case 'startsAt':
    case 'endsAt':
    case 'updatedAt': {
      const raw = field === 'updatedAt' ? silence.updatedAt : silence[field];
      return <>{raw ? new Date(raw).toLocaleString() : ''}</>;
    }
    case 'duration':
      return <>{getSilenceDuration(silence)}</>;
    case 'comment':
      return (
        <Tooltip title={silence.comment ?? ''}>
          <Typography
            variant="body1"
            sx={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {silence.comment ?? ''}
          </Typography>
        </Tooltip>
      );
    case 'createdBy':
      return <>{silence.createdBy}</>;
  }
}

function SilenceRow({
  silence,
  columnDefs,
  showActions,
  onExpire,
}: {
  silence: Silence;
  columnDefs: SilenceColumnDefinition[];
  showActions: boolean;
  onExpire: (silence: Silence) => void;
}): ReactElement {
  const isExpired = silence.state === 'expired';

  return (
    <TableRow hover>
      {columnDefs.map((col, colIdx) => (
        <TableCell key={colIdx}>{renderSilenceCell(silence, col.name)}</TableCell>
      ))}
      {showActions && (
        <TableCell>
          <Stack direction="row" spacing={0.5}>
            <Tooltip title={isExpired ? 'Already expired' : 'Expire silence'}>
              <span>
                <IconButton
                  size="small"
                  aria-label="Expire silence"
                  onClick={() => onExpire(silence)}
                  disabled={isExpired}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        </TableCell>
      )}
    </TableRow>
  );
}

/**
 * Silence table panel component.
 * Displays silences with matchers, status, creator, duration, and actions.
 */
export function SilenceTablePanel({ spec, queryResults, contentDimensions }: SilenceTablePanelProps): ReactElement {
  const datasourceSelector = useMemo(() => extractDatasourceSelector(queryResults), [queryResults]);
  const { data: amClient } = useDatasourceClient<AlertManagerClient>(datasourceSelector);
  const queryClient = useQueryClient();
  const statusFilterLabelId = useId();

  const [expireTarget, setExpireTarget] = useState<Silence | null>(null);
  const [isExpiring, setIsExpiring] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createKey, setCreateKey] = useState(0);
  const [isCreating, setIsCreating] = useState(false);
  const { successSnackbar, exceptionSnackbar } = useSnackbar();

  const handleOpenCreate = useCallback(() => {
    setCreateKey((previous) => previous + 1);
    setCreateOpen(true);
  }, []);

  const handleCreateSubmit = useCallback(
    async (silence: PostableSilence) => {
      if (!amClient) {
        exceptionSnackbar(new Error('Alertmanager datasource is unavailable'));
        return;
      }
      setIsCreating(true);
      await amClient
        .createSilence(silence)
        .then(() => {
          setCreateOpen(false);
          successSnackbar('Silence created successfully');
          queryClient.invalidateQueries({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
          queryClient.invalidateQueries({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
        })
        .catch(exceptionSnackbar)
        .finally(() => setIsCreating(false));
    },
    [amClient, queryClient, successSnackbar, exceptionSnackbar],
  );

  const handleExpire = useCallback(async () => {
    if (!amClient || !expireTarget) return;
    setIsExpiring(true);
    await amClient
      .deleteSilence(expireTarget.id)
      .then(() => {
        setExpireTarget(null);
        successSnackbar('Silence expired successfully');
        queryClient.invalidateQueries({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
        queryClient.invalidateQueries({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
      })
      .catch(exceptionSnackbar)
      .finally(() => setIsExpiring(false));
  }, [amClient, expireTarget, queryClient, successSnackbar, exceptionSnackbar]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SilenceState>('all');

  const effectiveActions = useMemo<SilenceAction[]>(
    () => spec.allowedActions ?? DEFAULT_SILENCE_ACTIONS,
    [spec.allowedActions],
  );
  const showActionsColumn = effectiveActions.includes('expire');
  const canCreate = effectiveActions.includes('create');

  const columnDefs = useMemo(() => {
    if (!spec.columns || spec.columns.length === 0) return DEFAULT_SILENCE_COLUMNS;
    const defaultNames = new Set(DEFAULT_SILENCE_COLUMNS.map((c) => c.name));
    const extra = spec.columns.filter((c) => !defaultNames.has(c.name));
    return [...DEFAULT_SILENCE_COLUMNS, ...extra];
  }, [spec.columns]);
  const totalColumns = columnDefs.length + (showActionsColumn ? 1 : 0);

  const initialSort = useMemo(() => getInitialSilenceSort(columnDefs), [columnDefs]);
  const [sortState, setSortState] = useState<SilenceSortState | null>(initialSort);

  const handleSortClick = useCallback((col: SilenceColumnDefinition): void => {
    setSortState((prev) => {
      if (prev?.fieldName === col.name) {
        return prev.direction === 'asc' ? { ...prev, direction: 'desc' } : null;
      }
      return { fieldName: col.name, direction: 'asc', mode: col.sortMode ?? inferSortMode(col.name) };
    });
  }, []);

  // Flatten all silences from all query results and assign stable keys before filtering/sorting
  const allSilences = useMemo(() => {
    return queryResults.flatMap((result) => result.data?.silences ?? []);
  }, [queryResults]);

  const keyedSilences = useMemo(() => buildKeyedSilences(allSilences), [allSilences]);

  const filteredSilences = useMemo(() => {
    const term = search.trim().toLowerCase();
    return keyedSilences.filter(({ silence: s }) => {
      if (statusFilter !== 'all' && s.state !== statusFilter) return false;
      if (!term) return true;
      if (s.state.toLowerCase().includes(term)) return true;
      if (s.createdBy.toLowerCase().includes(term)) return true;
      if (s.comment?.toLowerCase().includes(term)) return true;
      return s.matchers.some((m) => m.name.toLowerCase().includes(term) || m.value.toLowerCase().includes(term));
    });
  }, [keyedSilences, search, statusFilter]);

  const silences = useMemo(() => {
    if (!sortState) return filteredSilences;
    return [...filteredSilences].toSorted((a, b) => compareSilencesByColumn(a.silence, b.silence, sortState));
  }, [filteredSilences, sortState]);

  return (
    <>
      {allSilences.length === 0 ? (
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: contentDimensions?.height ?? '100%',
          }}
        >
          <Stack spacing={1.5} alignItems="center">
            <Typography>No silences to display</Typography>
            {canCreate && (
              <Button
                variant="outlined"
                size="small"
                startIcon={<PlusIcon fontSize="small" />}
                onClick={handleOpenCreate}
                disabled={!amClient}
              >
                Create Silence
              </Button>
            )}
          </Stack>
        </Box>
      ) : (
        <Stack spacing={1} sx={{ height: contentDimensions?.height, overflow: 'hidden' }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ px: 1, pt: 0.5 }}>
            <TextField
              size="small"
              placeholder="Search silences..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ flexGrow: 1, minWidth: 160 }}
              slotProps={{
                htmlInput: { 'aria-label': 'Search silences' },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <MagnifyIcon fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <FormControl size="small" sx={{ minWidth: 130 }}>
              <InputLabel id={statusFilterLabelId}>Status</InputLabel>
              <Select
                labelId={statusFilterLabelId}
                value={statusFilter}
                label="Status"
                onChange={(e) => setStatusFilter(e.target.value as 'all' | SilenceState)}
              >
                <MenuItem value="all">All</MenuItem>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="expired">Expired</MenuItem>
              </Select>
            </FormControl>
            {canCreate && (
              <Button
                variant="outlined"
                size="small"
                startIcon={<PlusIcon fontSize="small" />}
                onClick={handleOpenCreate}
                disabled={!amClient}
                sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                Create Silence
              </Button>
            )}
          </Stack>
          <TableContainer sx={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            <Table
              size="small"
              stickyHeader
              sx={(theme) => ({
                '& .MuiTableCell-root:not([colspan])': {
                  fontSize: theme.typography.body1.fontSize,
                  lineHeight: theme.typography.body1.lineHeight,
                  py: 1,
                },
              })}
            >
              <TableHead>
                <TableRow>
                  {columnDefs.map((col, colIdx) => (
                    <TableCell
                      key={colIdx}
                      sortDirection={sortState?.fieldName === col.name ? sortState.direction : false}
                    >
                      {col.enableSorting !== false ? (
                        <TableSortLabel
                          active={sortState?.fieldName === col.name}
                          direction={sortState?.fieldName === col.name ? sortState.direction : 'asc'}
                          onClick={() => handleSortClick(col)}
                        >
                          {col.header ?? DEFAULT_COLUMN_HEADERS[col.name]}
                        </TableSortLabel>
                      ) : (
                        (col.header ?? DEFAULT_COLUMN_HEADERS[col.name])
                      )}
                    </TableCell>
                  ))}
                  {showActionsColumn && <TableCell>Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {silences.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={totalColumns} align="center" sx={{ py: 4 }}>
                      <Typography color="text.secondary">No matching silences</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  silences.map(({ silence, key }) => (
                    <SilenceRow
                      key={key}
                      silence={silence}
                      columnDefs={columnDefs}
                      showActions={showActionsColumn}
                      onExpire={setExpireTarget}
                    />
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      )}
      {canCreate && (
        <SilenceForm
          key={createKey}
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onSubmit={handleCreateSubmit}
          isSubmitting={isCreating}
        />
      )}
      <Dialog open={!!expireTarget} onClose={() => setExpireTarget(null)}>
        <Dialog.Header onClose={() => setExpireTarget(null)}>Expire Silence</Dialog.Header>
        <Dialog.Content>
          Are you sure you want to expire this silence? Alerts matching its matchers will start firing again.
        </Dialog.Content>
        <Dialog.Actions>
          <Dialog.SecondaryButton onClick={() => setExpireTarget(null)}>Cancel</Dialog.SecondaryButton>
          <Dialog.PrimaryButton onClick={handleExpire} disabled={isExpiring}>
            {isExpiring ? 'Expiring...' : 'Expire'}
          </Dialog.PrimaryButton>
        </Dialog.Actions>
      </Dialog>
    </>
  );
}
