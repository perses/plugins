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
  Chip,
  IconButton,
  Link,
  Paper,
  Stack,
  TableCell,
  TableRow,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import { useSnackbar } from '@perses-dev/components';
import type { Alert } from '@perses-dev/spec';
import BookOpenIcon from 'mdi-material-ui/BookOpen';
import CodeJsonIcon from 'mdi-material-ui/CodeJson';
import ContentCopyIcon from 'mdi-material-ui/ContentCopy';
import OpenInNewIcon from 'mdi-material-ui/OpenInNew';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { LabelColorMapping, ResolvedAlertLink } from './alert-table-model';
import { normalizeUrlForComparison } from './alert-table-model';
import { getLabelColor, getSafeContrastText } from './label-colors';

export interface AlertDetailsRowProps {
  alert: Alert;
  colSpan: number;
  grouped?: boolean;
  mappingsByKey: Map<string, LabelColorMapping>;
  runbookAnnotationKey: string;
  sourceUrl?: string;
  runbookUrl?: string;
  resolvedLinks: ResolvedAlertLink[];
}

function formatTimestamp(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return date.toLocaleString();
}

function formatDurationSince(isoTimestamp: string, nowMs: number): string | undefined {
  const startMs = new Date(isoTimestamp).getTime();
  if (Number.isNaN(startMs)) return undefined;
  const diffMs = nowMs - startMs;
  if (diffMs < 0) return undefined;

  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  if (totalMinutes < 1) return '< 1m';

  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  return parts.join(' ');
}

function isAbsoluteHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!/^https?:\/\/\S+$/.test(trimmed)) return false;
  try {
    const { protocol } = new URL(trimmed);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function DetailRowLabel({ children }: { children: string }): ReactElement {
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      fontWeight={600}
      sx={{ minWidth: 104, flexShrink: 0, textTransform: 'uppercase', letterSpacing: 0.4, pt: 0.25 }}
    >
      {children}
    </Typography>
  );
}

const RELATIVE_TIME_REFRESH_MS = 30_000;

function AlertTimestamps({ startsAt, updatedAt }: { startsAt?: string; updatedAt?: string }): ReactElement {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!startsAt) return undefined;
    const intervalId = setInterval(() => {
      setNowMs(Date.now());
    }, RELATIVE_TIME_REFRESH_MS);
    return (): void => clearInterval(intervalId);
  }, [startsAt]);

  const elapsedDuration = startsAt ? formatDurationSince(startsAt, nowMs) : undefined;

  return (
    <Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap>
      {startsAt && (
        <Typography variant="caption" color="text.secondary">
          <strong>Started At:</strong> {formatTimestamp(startsAt)}
          {elapsedDuration ? ` (${elapsedDuration} ago)` : ''}
        </Typography>
      )}
      {updatedAt && (
        <Typography variant="caption" color="text.secondary">
          <strong>Updated At:</strong> {formatTimestamp(updatedAt)}
        </Typography>
      )}
    </Stack>
  );
}

function AlertAnnotationsSection({
  entries,
  runbookAnnotationKey,
}: {
  entries: Array<[string, string]>;
  runbookAnnotationKey: string;
}): ReactElement | null {
  if (entries.length === 0) return null;

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="flex-start">
      <DetailRowLabel>Annotations</DetailRowLabel>
      <Stack spacing={0.75} sx={{ flex: 1, minWidth: 0 }}>
        {entries.map(([key, value]) =>
          isAbsoluteHttpUrl(value) ? (
            <Stack key={key} direction="row" spacing={0.5} alignItems="center">
              <Typography variant="caption" color="text.secondary" fontWeight={600}>
                {key}
              </Typography>
              <Tooltip title={value.trim()}>
                <IconButton
                  size="small"
                  component="a"
                  href={value.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${key}`}
                  sx={{ p: 0.25 }}
                >
                  {key === runbookAnnotationKey ? (
                    <BookOpenIcon fontSize="small" />
                  ) : (
                    <OpenInNewIcon fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
            </Stack>
          ) : (
            <Box key={key}>
              <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                {key}
              </Typography>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {value}
              </Typography>
            </Box>
          ),
        )}
      </Stack>
    </Stack>
  );
}

function AlertLabelsSection({
  entries,
  mappingsByKey,
}: {
  entries: Array<[string, string]>;
  mappingsByKey: Map<string, LabelColorMapping>;
}): ReactElement | null {
  const theme = useTheme();
  if (entries.length === 0) return null;

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="flex-start">
      <DetailRowLabel>Labels</DetailRowLabel>
      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ flex: 1, minWidth: 0 }}>
        {entries.map(([key, value]) => {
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
    </Stack>
  );
}

function AlertLinksSection({
  sourceUrl,
  runbookUrl,
  resolvedLinks,
}: {
  sourceUrl?: string;
  runbookUrl?: string;
  resolvedLinks: ResolvedAlertLink[];
}): ReactElement | null {
  if (!sourceUrl && !runbookUrl && resolvedLinks.length === 0) return null;

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="flex-start">
      <DetailRowLabel>Links</DetailRowLabel>
      <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ flex: 1, minWidth: 0 }}>
        {sourceUrl && (
          <Link
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            variant="body2"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
          >
            Source
            <OpenInNewIcon fontSize="inherit" />
          </Link>
        )}
        {runbookUrl && (
          <Link
            href={runbookUrl}
            target="_blank"
            rel="noopener noreferrer"
            variant="body2"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
          >
            Runbook
            <OpenInNewIcon fontSize="inherit" />
          </Link>
        )}
        {resolvedLinks.map((resolved) => (
          <Link
            key={resolved.url}
            href={resolved.url}
            target={resolved.openNewTab ? '_blank' : undefined}
            rel={resolved.openNewTab ? 'noopener noreferrer' : undefined}
            variant="body2"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
          >
            {resolved.name}
            {resolved.openNewTab && <OpenInNewIcon fontSize="inherit" />}
          </Link>
        ))}
      </Stack>
    </Stack>
  );
}

function AlertReceiversSection({ receivers }: { receivers: string[] }): ReactElement | null {
  if (receivers.length === 0) return null;

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="flex-start">
      <DetailRowLabel>Receivers</DetailRowLabel>
      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ flex: 1, minWidth: 0 }}>
        {receivers.map((receiver) => (
          <Chip key={receiver} label={receiver} size="small" variant="outlined" />
        ))}
      </Stack>
    </Stack>
  );
}

function AlertSuppressedBySection({ suppressedBy }: { suppressedBy?: Alert['suppressedBy'] }): ReactElement | null {
  if (!suppressedBy || suppressedBy.length === 0) return null;

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="flex-start">
      <DetailRowLabel>Suppressed By</DetailRowLabel>
      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ flex: 1, minWidth: 0 }}>
        {suppressedBy.map((rule) => (
          <Chip
            key={`${rule.type}:${rule.id}`}
            label={`${rule.type}: ${rule.id}`}
            size="small"
            color="warning"
            variant="outlined"
          />
        ))}
      </Stack>
    </Stack>
  );
}

function getSortedAnnotationEntries(
  annotations: Record<string, string> | undefined,
  runbookAnnotationKey: string,
  runbookUrl: string | undefined,
  sourceUrl: string | undefined,
  resolvedLinks: ResolvedAlertLink[],
): Array<[string, string]> {
  if (!annotations) return [];
  const linkedUrls = new Set<string>(resolvedLinks.map((link) => normalizeUrlForComparison(link.url)));
  if (runbookUrl) linkedUrls.add(normalizeUrlForComparison(runbookUrl));
  if (sourceUrl) linkedUrls.add(normalizeUrlForComparison(sourceUrl));

  const priorityOrder = ['summary', 'description'];
  return Object.entries(annotations)
    .filter(([key, value]) => {
      if (runbookUrl && key === runbookAnnotationKey) return false;
      if (isAbsoluteHttpUrl(value) && linkedUrls.has(normalizeUrlForComparison(value))) return false;
      return true;
    })
    .toSorted(([a], [b]) => {
      const aIdx = priorityOrder.indexOf(a);
      const bIdx = priorityOrder.indexOf(b);
      if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
      if (aIdx !== -1) return -1;
      if (bIdx !== -1) return 1;
      return a.localeCompare(b);
    });
}

/**
 * Expandable inline detail row rendered beneath an alert row in AlertTable.
 */
export function AlertDetailsRow({
  alert,
  colSpan,
  grouped = true,
  mappingsByKey,
  runbookAnnotationKey,
  sourceUrl,
  runbookUrl,
  resolvedLinks,
}: AlertDetailsRowProps): ReactElement {
  const theme = useTheme();
  const { successSnackbar, exceptionSnackbar } = useSnackbar();
  const [showRawJson, setShowRawJson] = useState(false);

  const rawJson = useMemo(() => (showRawJson ? JSON.stringify(alert, null, 2) : ''), [alert, showRawJson]);

  const handleCopyJson = useCallback(async (): Promise<void> => {
    if (!navigator.clipboard?.writeText) {
      exceptionSnackbar(new Error('Clipboard access is unavailable in this browser context'));
      return;
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(alert, null, 2));
      successSnackbar('Alert JSON copied to clipboard');
    } catch (err) {
      exceptionSnackbar(err);
    }
  }, [alert, successSnackbar, exceptionSnackbar]);

  const annotationEntries = useMemo(
    () => getSortedAnnotationEntries(alert.annotations, runbookAnnotationKey, runbookUrl, sourceUrl, resolvedLinks),
    [alert.annotations, runbookAnnotationKey, runbookUrl, sourceUrl, resolvedLinks],
  );

  const labelEntries = useMemo(() => {
    return Object.entries(alert.labels).toSorted(([a], [b]) => a.localeCompare(b));
  }, [alert.labels]);

  const uniqueReceivers = useMemo(() => {
    if (!alert.receivers || alert.receivers.length === 0) return [];
    return [...new Set(alert.receivers)];
  }, [alert.receivers]);

  return (
    <TableRow>
      <TableCell colSpan={colSpan} sx={{ pt: 0, pb: 1.5, pl: grouped ? 7.5 : 5.5, pr: 2 }}>
        <Paper variant="outlined" sx={{ p: 2, bgcolor: 'background.default' }}>
          <Stack spacing={1.5}>
            <Stack
              direction="row"
              spacing={2}
              alignItems="center"
              justifyContent="space-between"
              flexWrap="wrap"
              useFlexGap
            >
              <AlertTimestamps startsAt={alert.startsAt} updatedAt={alert.updatedAt} />
              <Stack direction="row" spacing={1}>
                <Button
                  size="small"
                  variant="text"
                  aria-expanded={showRawJson}
                  startIcon={<CodeJsonIcon fontSize="small" />}
                  onClick={() => setShowRawJson((prev) => !prev)}
                >
                  {showRawJson ? 'Hide JSON' : 'Show JSON'}
                </Button>
                <Button
                  size="small"
                  variant="text"
                  startIcon={<ContentCopyIcon fontSize="small" />}
                  onClick={handleCopyJson}
                >
                  Copy JSON
                </Button>
              </Stack>
            </Stack>

            <AlertAnnotationsSection entries={annotationEntries} runbookAnnotationKey={runbookAnnotationKey} />
            <AlertLabelsSection entries={labelEntries} mappingsByKey={mappingsByKey} />
            <AlertLinksSection sourceUrl={sourceUrl} runbookUrl={runbookUrl} resolvedLinks={resolvedLinks} />
            <AlertReceiversSection receivers={uniqueReceivers} />
            <AlertSuppressedBySection suppressedBy={alert.suppressedBy} />

            {showRawJson && (
              <Box
                component="pre"
                sx={{
                  m: 0,
                  p: 1.5,
                  borderRadius: 1,
                  bgcolor: 'background.paper',
                  border: `1px solid ${theme.palette.divider}`,
                  overflow: 'auto',
                  maxHeight: 320,
                  fontSize: '0.75rem',
                  fontFamily: 'monospace',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {rawJson}
              </Box>
            )}
          </Stack>
        </Paper>
      </TableCell>
    </TableRow>
  );
}
