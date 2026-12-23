// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// You may not use this file except in compliance with the License.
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
  Collapse,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  useTheme,
} from '@mui/material';
import type { LogEntry } from '@perses-dev/spec';
import Check from 'mdi-material-ui/Check';
import ChevronDown from 'mdi-material-ui/ChevronDown';
import ChevronRight from 'mdi-material-ui/ChevronRight';
import CodeJson from 'mdi-material-ui/CodeJson';
import ContentCopy from 'mdi-material-ui/ContentCopy';
import FormatQuoteClose from 'mdi-material-ui/FormatQuoteClose';
import type { ReactNode } from 'react';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ansiToSanitizedHtml, stripAnsi } from '../../utils/ansi';
import { formatLogAsJson, formatLogEntry, formatLogMessage } from '../../utils/copyHelpers';
import type { ResolvedColumn } from '../column-resolution';
import { useSeverityColor } from '../hooks/useSeverity';
import { LogDetailsTable } from './LogDetailsTable';
import { LogLabelCell } from './LogLabelCell';
import { ExpandButton, LogRowContainer, LogRowContent, LogText } from './LogsStyles';
import { LogTimestamp } from './LogTimestamp';

import './ansiColors.css';

const COPY_SUCCESS_DURATION_MS = 1500;

interface LogRowProps {
  log?: LogEntry;
  index: number;
  isExpanded: boolean;
  onToggle: (index: number) => void;
  isExpandable?: boolean;
  allowWrap?: boolean;
  isSelected?: boolean;
  onSelect?: (index: number, event: React.MouseEvent) => void;
  itemActionButtons?: ReactNode[];
  resolvedColumns: ResolvedColumn[];
  gridTemplateColumns: string;
}

const DefaultLogRow: React.FC<LogRowProps> = ({
  log,
  isExpanded,
  index,
  onToggle,
  isExpandable = true,
  allowWrap = false,
  isSelected = false,
  onSelect,
  itemActionButtons,
  resolvedColumns,
  gridTemplateColumns,
}) => {
  const theme = useTheme();
  const severityColor = useSeverityColor(log);
  const ansiHtml = useMemo(() => (log ? ansiToSanitizedHtml(log.line) : null), [log]);
  const [isHovered, setIsHovered] = useState(false);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const copyTimeoutRef = useRef<number | null>(null);

  // Cleanup timeout on unmount
  useEffect(() => {
    return (): void => {
      if (copyTimeoutRef.current) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleToggle = useCallback(
    (e: React.MouseEvent) => {
      if (isExpandable) {
        e.stopPropagation();
        onToggle(index);
      }
    },
    [isExpandable, onToggle, index],
  );

  const handleRowMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (onSelect) {
        onSelect(index, e);
      }
    },
    [onSelect, index],
  );

  const handleOpenMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    setAnchorEl(e.currentTarget);
  }, []);

  const handleCloseMenu = useCallback(() => {
    setAnchorEl(null);
    setIsHovered(false);
  }, []);

  const handleCopy = useCallback(
    async (format: 'full' | 'message' | 'json') => {
      if (!log) return;

      let text: string;
      switch (format) {
        case 'message':
          text = formatLogMessage(log);
          break;
        case 'json':
          text = formatLogAsJson(log);
          break;
        case 'full':
        default:
          text = formatLogEntry(log);
      }

      await navigator.clipboard.writeText(text);
      setCopySuccess(true);
      handleCloseMenu();

      // Clear existing timeout
      if (copyTimeoutRef.current) {
        window.clearTimeout(copyTimeoutRef.current);
      }

      // Reset success state after configured duration
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopySuccess(false);
      }, COPY_SUCCESS_DURATION_MS);
    },
    [log, handleCloseMenu],
  );

  if (!log) return null;

  const renderColumn = (column: ResolvedColumn): ReactNode => {
    switch (column.type) {
      case 'timestamp':
        return (
          <Box key={column.name} sx={{ minWidth: column.width ?? 160, overflow: 'hidden' }}>
            <LogTimestamp timestamp={log.timestamp} />
          </Box>
        );
      case 'line': {
        const wrapLine = column.allowWrap ?? allowWrap;
        const content = ansiHtml ? (
          <LogText variant="body2" allowWrap={wrapLine} dangerouslySetInnerHTML={{ __html: ansiHtml }} />
        ) : (
          <LogText variant="body2" allowWrap={wrapLine}>
            {log.line}
          </LogText>
        );

        return (
          <Box
            key={column.name}
            sx={{
              display: 'flex',
              gap: '10px',
              alignItems: 'center',
              minWidth: column.width ?? 150,
              overflow: 'hidden',
            }}
          >
            {wrapLine ? content : <Tooltip title={stripAnsi(log.line)}>{content}</Tooltip>}
          </Box>
        );
      }
      case 'label':
        return (
          <LogLabelCell
            key={column.name}
            value={log.labels[column.name]}
            allowWrap={column.allowWrap}
            minWidth={column.width}
          />
        );
      default:
        return null;
    }
  };

  return (
    <LogRowContainer
      severityColor={severityColor}
      ref={rowRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        if (!anchorEl) {
          setIsHovered(false);
        }
      }}
      data-log-index={index}
      data-testid={`log-row-container-${index}`}
    >
      <LogRowContent
        onMouseDown={handleRowMouseDown}
        gridTemplateColumns={gridTemplateColumns}
        isHighlighted={Boolean(anchorEl)}
        isSelected={isSelected}
      >
        {isExpandable && (
          <Box
            onClick={handleToggle}
            sx={{
              display: 'flex',
              alignItems: 'center',
              width: '16px',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <ExpandButton size="small" isExpanded={isExpanded}>
              <ChevronRight sx={{ fontSize: '12px' }} />
            </ExpandButton>
          </Box>
        )}

        {resolvedColumns.map(renderColumn)}

        <Box
          sx={{
            display: 'flex',
            gap: '4px',
            alignItems: 'center',
            opacity: isHovered || Boolean(anchorEl) || copySuccess ? 1 : 0,
            pointerEvents: isHovered || Boolean(anchorEl) || copySuccess ? 'auto' : 'none',
            transition: 'opacity 0.08s ease',
          }}
        >
          <Tooltip title={copySuccess ? 'Copied!' : 'Copy options'}>
            <IconButton
              size="small"
              onClick={handleOpenMenu}
              aria-label="Copy log options"
              sx={{
                padding: '4px',
                color: copySuccess ? theme.palette.success.main : theme.palette.text.secondary,
                '&:hover': {
                  color: copySuccess ? theme.palette.success.main : theme.palette.primary.main,
                  backgroundColor: theme.palette.action.hover,
                },
                borderRadius: '4px',
                display: 'flex',
                gap: '2px',
              }}
            >
              {copySuccess ? (
                <Check sx={{ fontSize: '14px' }} />
              ) : (
                <>
                  <ContentCopy sx={{ fontSize: '14px' }} />
                  <ChevronDown sx={{ fontSize: '12px' }} />
                </>
              )}
            </IconButton>
          </Tooltip>
          {itemActionButtons?.map((btn, i) => (
            <React.Fragment key={i}>{btn}</React.Fragment>
          ))}
          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={handleCloseMenu}
            onClick={(e) => e.stopPropagation()}
            aria-label="Copy format options"
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{
              paper: {
                sx: { mt: 0.5, minWidth: 180, boxShadow: theme.shadows[3] },
              },
            }}
          >
            <MenuItem
              onClick={() => handleCopy('full')}
              sx={{ py: 1, '&:hover': { backgroundColor: theme.palette.action.hover } }}
            >
              <ListItemIcon>
                <ContentCopy fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="Copy log"
                secondary="Timestamp + labels + message"
                slotProps={{ primary: { fontSize: '14px' }, secondary: { fontSize: '11px' } }}
              />
            </MenuItem>
            <MenuItem
              onClick={() => handleCopy('message')}
              sx={{ py: 1, '&:hover': { backgroundColor: theme.palette.action.hover } }}
            >
              <ListItemIcon>
                <FormatQuoteClose fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="Copy message"
                secondary="Message text only"
                slotProps={{ primary: { fontSize: '14px' }, secondary: { fontSize: '11px' } }}
              />
            </MenuItem>
            <MenuItem
              onClick={() => handleCopy('json')}
              sx={{ py: 1, '&:hover': { backgroundColor: theme.palette.action.hover } }}
            >
              <ListItemIcon>
                <CodeJson fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="Copy as JSON"
                secondary="Full log entry"
                slotProps={{ primary: { fontSize: '14px' }, secondary: { fontSize: '11px' } }}
              />
            </MenuItem>
          </Menu>
        </Box>
      </LogRowContent>

      <Collapse in={isExpanded} timeout={200}>
        <Box sx={{ padding: '8px', paddingLeft: isExpandable ? '36px' : '8px' }}>
          <LogDetailsTable log={log.labels} />
        </Box>
      </Collapse>
    </LogRowContainer>
  );
};

export const LogRow = memo(DefaultLogRow);
LogRow.displayName = 'LogRow';
