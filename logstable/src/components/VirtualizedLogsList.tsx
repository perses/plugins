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

import { Box, Button, ButtonGroup, IconButton, Popover, useTheme } from '@mui/material';
import { useSelection } from '@perses-dev/components';
import { formatForDisplay, useSelectionItemActions } from '@perses-dev/dashboards';
import type { ActionOptions } from '@perses-dev/plugin-system';
import { useAllVariableValues } from '@perses-dev/plugin-system';
import type { LogEntry } from '@perses-dev/spec';
import CloseIcon from 'mdi-material-ui/Close';
import type { ReactNode } from 'react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Virtuoso } from 'react-virtuoso';

import type { LogsTableOptions } from '../model';
import { formatLogEntries, formatLogMessage } from '../utils/copyHelpers';
import type { ResolvedColumn } from './column-resolution';
import { buildGridTemplate, resolveColumns } from './column-resolution';
import { LogRow } from './LogRow';
import type { SortState } from './logs-table-sorting';
import { compareLogsByColumn } from './logs-table-sorting';
import { LogsTableHeader } from './LogsTableHeader';

const PERSES_LOGSTABLE_HINTS_DISMISSED = 'PERSES_LOGSTABLE_HINTS_DISMISSED';
const COPY_TOAST_DURATION_MS = 5000;
type CopyFormat = 'full' | 'message' | 'json';
const COPY_FORMAT_LABELS: Record<CopyFormat, string> = {
  full: 'Full',
  message: 'Message',
  json: 'JSON',
};

// Platform-aware modifier key display using TanStack's formatForDisplay
const modKeyDisplay = formatForDisplay('Mod');

interface VirtualizedLogsListProps {
  logs: LogEntry[];
  spec: LogsTableOptions;
  expandedRows: Set<number>;
  onToggleExpand: (index: number) => void;
}

/**
 * Determines initial sort state from column definitions.
 * Uses the first column with a `sort` value, or defaults to timestamp desc.
 */
function getInitialSortState(
  columns: LogsTableOptions['columns'],
  resolvedColumns: ResolvedColumn[],
): SortState | null {
  // Check if any column definition has an explicit sort
  if (columns) {
    for (const col of columns) {
      if (col.sort) {
        const resolved = resolvedColumns.find((rc) => rc.name === col.name);
        if (resolved) {
          return {
            columnName: col.name,
            direction: col.sort,
            mode: resolved.sortMode,
          };
        }
      }
    }
  }

  // Default: sort by timestamp descending if timestamp column exists
  const timestampCol = resolvedColumns.find((rc) => rc.name === 'timestamp');
  if (timestampCol) {
    return {
      columnName: 'timestamp',
      direction: 'desc',
      mode: 'timestamp',
    };
  }

  return null;
}

export const VirtualizedLogsList: React.FC<VirtualizedLogsListProps> = ({
  logs,
  spec,
  expandedRows,
  onToggleExpand,
}) => {
  const theme = useTheme();
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null);
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null);
  const selectedRowsRef = useRef<Set<number>>(selectedRows);
  const [copyPopoverAnchor, setCopyPopoverAnchor] = useState<{ x: number; y: number } | null>(null);
  const [lastCopiedFormat, setLastCopiedFormat] = useState<CopyFormat>('full');
  const [lastCopiedCount, setLastCopiedCount] = useState(0);
  const copyPopoverTimerRef = useRef<number | null>(null);
  const [isHintsDismissed, setIsHintsDismissed] = useState(() => {
    try {
      return localStorage.getItem(PERSES_LOGSTABLE_HINTS_DISMISSED) === 'true';
    } catch {
      return false;
    }
  });

  const selectionEnabled = spec.selection?.enabled ?? false;
  const { setSelection, clearSelection } = useSelection<LogEntry, number>();

  const allVariables = useAllVariableValues();
  const itemActionsConfig = spec.actions ? (spec.actions as ActionOptions) : undefined;
  const itemActionsListConfig = useMemo(
    () => (itemActionsConfig?.enabled && itemActionsConfig.displayWithItem ? itemActionsConfig.actionsList : []),
    [itemActionsConfig],
  );

  const { getItemActionButtons, confirmDialog } = useSelectionItemActions<number>({
    actions: itemActionsListConfig,
    variableState: allVariables,
  });

  // Column resolution
  const resolvedColumns = useMemo(
    () => resolveColumns(spec.columns, spec.showTime, spec.allowWrap),
    [spec.columns, spec.showTime, spec.allowWrap],
  );

  const gridTemplate = useMemo(
    () => buildGridTemplate(resolvedColumns, spec.enableDetails ?? true),
    [resolvedColumns, spec.enableDetails],
  );

  // Sorting
  const [sortState, setSortState] = useState<SortState | null>(() =>
    getInitialSortState(spec.columns, resolvedColumns),
  );

  const handleSortClick = useCallback((column: ResolvedColumn) => {
    setSortState((prev) => {
      if (prev?.columnName === column.name) {
        if (prev.direction === 'asc') return { ...prev, direction: 'desc' as const };
        return null;
      }
      return { columnName: column.name, direction: 'asc' as const, mode: column.sortMode };
    });
  }, []);

  const sortedLogs = useMemo(() => {
    if (!sortState) return logs;
    return [...logs].toSorted((a, b) => compareLogsByColumn(a, b, sortState));
  }, [logs, sortState]);

  useEffect(() => {
    selectedRowsRef.current = selectedRows;
  }, [selectedRows]);

  // Sync local selection state with context when selection is enabled
  useEffect(() => {
    if (!selectionEnabled) return;

    if (selectedRows.size === 0) {
      clearSelection();
    } else {
      const selectionItems = Array.from(selectedRows)
        .map((index) => {
          const log = sortedLogs[index];
          return log ? { id: index, item: log } : null;
        })
        .filter((entry): entry is { id: number; item: LogEntry } => entry !== null);
      setSelection(selectionItems);
    }
  }, [selectedRows, sortedLogs, selectionEnabled, setSelection, clearSelection]);

  const handleDismissHints = useCallback(() => {
    setIsHintsDismissed(true);
    try {
      localStorage.setItem(PERSES_LOGSTABLE_HINTS_DISMISSED, 'true');
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  const showCopyPopover = useCallback((format: 'full' | 'message' | 'json' = 'full', count: number) => {
    // Show toast at bottom-right corner
    const x = window.innerWidth - 32;
    const y = window.innerHeight - 32;
    setCopyPopoverAnchor({ x, y });
    setLastCopiedFormat(format);
    setLastCopiedCount(count);

    // Clear existing timer
    if (copyPopoverTimerRef.current) {
      window.clearTimeout(copyPopoverTimerRef.current);
    }

    // Auto-dismiss after configured duration
    copyPopoverTimerRef.current = window.setTimeout(() => {
      setCopyPopoverAnchor(null);
    }, COPY_TOAST_DURATION_MS);
  }, []);

  const handleCloseCopyPopover = useCallback(() => {
    if (copyPopoverTimerRef.current) {
      window.clearTimeout(copyPopoverTimerRef.current);
    }
    setCopyPopoverAnchor(null);
  }, []);

  const handleCopyInFormat = useCallback(
    async (format: 'full' | 'message' | 'json') => {
      const selectedLogs = Array.from(selectedRowsRef.current)
        .toSorted((a, b) => a - b)
        .map((index) => sortedLogs[index])
        .filter((log) => log !== undefined);

      let text: string;
      if (format === 'message') {
        text = selectedLogs.map(formatLogMessage).join('\n');
      } else if (format === 'json') {
        text = JSON.stringify(selectedLogs, null, 2);
      } else {
        text = formatLogEntries(selectedLogs);
      }

      await navigator.clipboard.writeText(text);
      showCopyPopover(format, selectedLogs.length);
    },
    [sortedLogs, showCopyPopover],
  );

  const handleRowSelect = useCallback(
    (index: number, event: React.MouseEvent) => {
      if (event.shiftKey) {
        // Prevent text selection during shift-click
        event.preventDefault();
        window.getSelection()?.removeAllRanges();

        if (lastSelectedIndex !== null) {
          // Range selection: select all rows between anchor and current
          const start = Math.min(lastSelectedIndex, index);
          const end = Math.max(lastSelectedIndex, index);
          const newSelection = new Set<number>();
          for (let i = start; i <= end; i++) {
            newSelection.add(i);
          }
          setSelectedRows(newSelection);
        } else {
          // No anchor set: just select this row and set as anchor
          const newSelection = new Set([index]);
          setSelectedRows(newSelection);
          setLastSelectedIndex(index);
        }
      } else if (event.ctrlKey || event.metaKey) {
        // Prevent text selection during cmd/ctrl-click
        event.preventDefault();
        window.getSelection()?.removeAllRanges();

        // Toggle individual row (additive selection)
        const newSelection = new Set(selectedRows);
        if (newSelection.has(index)) {
          newSelection.delete(index);
        } else {
          newSelection.add(index);
        }
        setSelectedRows(newSelection);
        setLastSelectedIndex(index);
      } else {
        // Plain click: set as anchor for future shift-clicks
        // Don't prevent default to allow text selection
        setLastSelectedIndex(index);
      }
    },
    [selectedRows, lastSelectedIndex],
  );

  const renderLogRow = useCallback(
    (index: number): ReactNode | null => {
      const log = sortedLogs[index];
      if (!log) return null;

      const itemActionButtons: ReactNode[] = itemActionsListConfig?.length
        ? getItemActionButtons({ id: index, data: log as unknown as Record<string, unknown> })
        : [];

      return (
        <LogRow
          isExpandable={spec.enableDetails}
          log={log}
          index={index}
          isExpanded={expandedRows.has(index)}
          onToggle={onToggleExpand}
          allowWrap={spec.allowWrap}
          isSelected={selectedRows.has(index)}
          onSelect={handleRowSelect}
          itemActionButtons={itemActionButtons}
          resolvedColumns={resolvedColumns}
          gridTemplateColumns={gridTemplate}
        />
      );
    },
    [
      sortedLogs,
      itemActionsListConfig,
      getItemActionButtons,
      spec.enableDetails,
      spec.allowWrap,
      expandedRows,
      onToggleExpand,
      selectedRows,
      handleRowSelect,
      resolvedColumns,
      gridTemplate,
    ],
  );

  const handleCopy = (e: React.ClipboardEvent<HTMLDivElement>): void => {
    const selection = window.getSelection();
    const hasTextSelection = selection && selection.rangeCount > 0 && selection.toString().length > 0;

    // If user has text selected, let browser handle it normally
    if (hasTextSelection) {
      return;
    }

    // If rows are selected, copy those
    const currentSelectedRows = selectedRowsRef.current;
    if (currentSelectedRows.size > 0) {
      e.preventDefault();
      const selectedLogs = Array.from(currentSelectedRows)
        .toSorted((a, b) => a - b)
        .map((index) => sortedLogs[index])
        .filter((log) => log !== undefined);
      const formattedText = formatLogEntries(selectedLogs);
      e.clipboardData.setData('text/plain', formattedText);
    }
  };

  // Keyboard shortcuts for selection
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent): Promise<void> => {
      // Cmd/Ctrl+A: Select all logs
      if ((e.metaKey || e.ctrlKey) && e.key === 'a') {
        e.preventDefault();
        const allIndices = new Set(sortedLogs.map((_, index) => index));
        setSelectedRows(allIndices);
        if (sortedLogs.length > 0) {
          setLastSelectedIndex(sortedLogs.length - 1);
        }
      }

      // Cmd/Ctrl+C: Copy selected rows
      if ((e.metaKey || e.ctrlKey) && e.key === 'c') {
        const selection = window.getSelection();
        const hasTextSelection = selection && selection.rangeCount > 0 && selection.toString().length > 0;

        // Only handle if we have selected rows and no text selection
        if (selectedRowsRef.current.size > 0 && !hasTextSelection) {
          e.preventDefault();
          const selectedLogs = Array.from(selectedRowsRef.current)
            .toSorted((a, b) => a - b)
            .map((index) => sortedLogs[index])
            .filter((log) => log !== undefined);
          const formattedText = formatLogEntries(selectedLogs);
          await navigator.clipboard.writeText(formattedText);
          showCopyPopover('full', selectedLogs.length);
        }
      }

      // Escape: Clear selection
      if (e.key === 'Escape' && selectedRows.size > 0) {
        setSelectedRows(new Set());
        setLastSelectedIndex(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return (): void => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [sortedLogs, selectedRows, showCopyPopover]);

  // Cleanup timer on unmount
  useEffect(() => {
    return (): void => {
      if (copyPopoverTimerRef.current) {
        window.clearTimeout(copyPopoverTimerRef.current);
      }
    };
  }, []);

  return (
    <>
      {confirmDialog}
      <Box
        sx={{
          height: '100%',
          backgroundColor: theme.palette.background.default,
          overflow: 'hidden',
          boxShadow: theme.shadows[1],
          display: 'flex',
          flexDirection: 'column',
        }}
        onCopy={handleCopy}
      >
        {!isHintsDismissed && (
          <Box
            sx={{
              px: 2,
              py: 0.75,
              fontSize: '12px',
              color: theme.palette.text.secondary,
              backgroundColor: theme.palette.background.paper,
              borderBottom: `1px solid ${theme.palette.divider}`,
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              flexShrink: 0,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flex: 1 }}>
              <Box component="span" sx={{ opacity: 0.8 }}>
                {modKeyDisplay}+Click to select
              </Box>
              <Box component="span" sx={{ opacity: 0.6 }}>
                •
              </Box>
              <Box component="span" sx={{ opacity: 0.8 }}>
                Shift+Click for range
              </Box>
              <Box component="span" sx={{ opacity: 0.6 }}>
                •
              </Box>
              <Box component="span" sx={{ opacity: 0.8 }}>
                {modKeyDisplay}+C to copy
              </Box>
              <Box component="span" sx={{ opacity: 0.6 }}>
                •
              </Box>
              <Box component="span" sx={{ opacity: 0.8 }}>
                Esc to clear
              </Box>
            </Box>
            <IconButton
              size="small"
              onClick={handleDismissHints}
              sx={{
                opacity: 0.6,
                '&:hover': { opacity: 1 },
                padding: 0.5,
              }}
              aria-label="Dismiss hints"
            >
              <CloseIcon sx={{ fontSize: '16px' }} />
            </IconButton>
          </Box>
        )}
        <Box ref={setScrollParent} sx={{ overflow: 'auto', flexGrow: 1 }}>
          <LogsTableHeader
            resolvedColumns={resolvedColumns}
            gridTemplateColumns={gridTemplate}
            isExpandable={spec.enableDetails ?? true}
            actionCount={itemActionsListConfig?.length ?? 0}
            sortState={sortState}
            onSortClick={handleSortClick}
          />
          {scrollParent && (
            <Virtuoso
              customScrollParent={scrollParent}
              defaultItemHeight={24}
              initialItemCount={spec.showAll ? sortedLogs.length : undefined}
              totalCount={sortedLogs.length}
              itemContent={renderLogRow}
            />
          )}
        </Box>
        <Popover
          open={Boolean(copyPopoverAnchor)}
          anchorReference="anchorPosition"
          anchorPosition={copyPopoverAnchor ? { top: copyPopoverAnchor.y, left: copyPopoverAnchor.x } : undefined}
          onClose={handleCloseCopyPopover}
          disableScrollLock
          disableAutoFocus
          disableRestoreFocus
          disableEnforceFocus
          anchorOrigin={{
            vertical: 'bottom',
            horizontal: 'right',
          }}
          transformOrigin={{
            vertical: 'bottom',
            horizontal: 'right',
          }}
          slotProps={{
            paper: {
              sx: {
                px: 2,
                py: 1.5,
                boxShadow: theme.shadows[8],
                borderRadius: 2,
                pointerEvents: 'auto',
              },
            },
          }}
          sx={{
            pointerEvents: 'none',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box
              sx={{
                fontSize: '14px',
                color: theme.palette.text.primary,
                fontWeight: 500,
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
              }}
            >
              ✓ Copied {lastCopiedCount} {lastCopiedCount === 1 ? 'log' : 'logs'} as{' '}
              <Box
                component="span"
                sx={{ color: theme.palette.primary.main, minWidth: '60px', display: 'inline-block' }}
              >
                {COPY_FORMAT_LABELS[lastCopiedFormat]}
              </Box>
            </Box>
            <ButtonGroup size="small" variant="outlined">
              <Button
                onClick={() => handleCopyInFormat('full')}
                sx={{
                  fontSize: '12px',
                  textTransform: 'none',
                  minWidth: '52px',
                  fontWeight: lastCopiedFormat === 'full' ? 600 : 400,
                  bgcolor: lastCopiedFormat === 'full' ? theme.palette.action.selected : 'transparent',
                }}
              >
                Full
              </Button>
              <Button
                onClick={() => handleCopyInFormat('message')}
                sx={{
                  fontSize: '12px',
                  textTransform: 'none',
                  minWidth: '74px',
                  fontWeight: lastCopiedFormat === 'message' ? 600 : 400,
                  bgcolor: lastCopiedFormat === 'message' ? theme.palette.action.selected : 'transparent',
                }}
              >
                Message
              </Button>
              <Button
                onClick={() => handleCopyInFormat('json')}
                sx={{
                  fontSize: '12px',
                  textTransform: 'none',
                  minWidth: '52px',
                  fontWeight: lastCopiedFormat === 'json' ? 600 : 400,
                  bgcolor: lastCopiedFormat === 'json' ? theme.palette.action.selected : 'transparent',
                }}
              >
                JSON
              </Button>
            </ButtonGroup>
          </Box>
        </Popover>
      </Box>
    </>
  );
};
