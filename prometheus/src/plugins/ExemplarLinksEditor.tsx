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

import { Box, Button, IconButton, Stack, TextField, Typography } from '@mui/material';
import { isSafeUrl } from '@perses-dev/components';
import MinusIcon from 'mdi-material-ui/Minus';
import PlusIcon from 'mdi-material-ui/Plus';
import type { ReactElement } from 'react';

import {
  fillUrlTemplate,
  hasDashboardVariables,
  hasTraceIdPlaceholder,
} from './prometheus-time-series-query/exemplar-links';
import type { PrometheusExemplarLinkSpec } from './types';

const DEFAULT_TRACE_ID_LABEL = 'trace_id';

// Only used to tell a relative URL from one that cannot be parsed, like isSafeUrl does.
const RELATIVE_URL_BASE = 'http://perses.local';

// Sample values for the variables of a URL, when checking whether it can be parsed.
const URL_SAMPLE_VALUES = ['0', 'x'];

// Not URL.canParse: it needs Chrome 120 or Safari 17, and Perses still supports older browsers.
function canParseUrl(url: string, base?: string): boolean {
  try {
    return Boolean(new URL(url, base));
  } catch {
    return false;
  }
}

/**
 * Returns the error or the warning to show under the URL of a link, if any.
 */
function getUrlHelperText(url: string): { error: boolean; text?: string } {
  if (url === '') return { error: true };
  // A template can be unparsable until its variables are replaced (e.g. a port given by a variable):
  // it is left to the validation of the datasource rather than reported as an unsafe scheme.
  if (canParseUrl(url, RELATIVE_URL_BASE) && !isSafeUrl(url)) {
    return { error: true, text: 'Only http, https and relative URLs (and a few other schemes) are allowed' };
  }
  // The variables are only known at runtime: the URL is checked with sample values instead. No single
  // value fits every position (a port needs digits, the end of a host cannot be only digits), so the
  // URL is valid when one of them parses.
  const filled = URL_SAMPLE_VALUES.map((sample) => fillUrlTemplate(url, sample)).find((candidate) =>
    canParseUrl(candidate, RELATIVE_URL_BASE),
  );
  if (filled === undefined) {
    // With dashboard variables, a combination of values the samples do not cover can still be valid.
    return hasDashboardVariables(url)
      ? { error: false, text: 'The URL may not be valid once its variables are replaced' }
      : { error: false, text: 'The URL cannot be parsed: the link will not be shown' };
  }
  // A URL starting with a variable can be an absolute one once the variable is replaced.
  if (!url.startsWith('$') && !canParseUrl(filled) && !url.startsWith('/')) {
    return { error: false, text: 'Add a scheme (e.g. https://) for another site, or start with / for a Perses page' };
  }
  if (!hasTraceIdPlaceholder(url)) {
    return { error: false, text: 'The URL has no ${traceId} placeholder: the trace ID will not be in the link' };
  }
  return { error: false };
}

export interface ExemplarLinksEditorProps {
  value: PrometheusExemplarLinkSpec[] | undefined;
  onChange: (links: PrometheusExemplarLinkSpec[] | undefined) => void;
  isReadonly?: boolean;
}

/**
 * Editor for the links attached to the exemplars of a Prometheus datasource.
 */
export function ExemplarLinksEditor({ value, onChange, isReadonly }: ExemplarLinksEditorProps): ReactElement {
  const links = value ?? [];

  const updateLink = (index: number, patch: Partial<PrometheusExemplarLinkSpec>): void => {
    onChange(
      links.map((link, i) => {
        if (i !== index) return link;
        const { name, ...updated } = { ...link, ...patch };
        // The name is optional: an empty one is left out of the spec.
        return name ? { name, ...updated } : updated;
      }),
    );
  };

  const addLink = (): void => {
    onChange([...links, { url: '', traceIDLabel: DEFAULT_TRACE_ID_LABEL }]);
  };

  const removeLink = (index: number): void => {
    const remaining = links.filter((_, i) => i !== index);
    onChange(remaining.length > 0 ? remaining : undefined);
  };

  return (
    <Stack spacing={1} mt={1}>
      <Typography variant="subtitle1">Links</Typography>
      <Typography variant="body2" color="textSecondary">
        Links are shown when clicking an exemplar, e.g. to open its trace in a tracing UI. Use{' '}
        <code>{'${traceId}'}</code> in the URL where the trace ID must go: it is replaced with the value of the given
        exemplar label.
      </Typography>
      {links.map((link, index) => {
        const urlHelper = getUrlHelperText(link.url);
        return (
          <Box
            // oxlint-disable-next-line react/no-array-index-key -- links have no identifier of their own, and every field is controlled by the spec
            key={index}
            component="fieldset"
            aria-label={`Link ${index + 1}`}
            sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, border: 0, margin: 0, padding: 0, minWidth: 0 }}
          >
            <Box display="flex" flexWrap="wrap" gap={2} flexGrow={1}>
              <TextField
                size="small"
                label="Name"
                value={link.name ?? ''}
                placeholder="Optional"
                disabled={isReadonly}
                onChange={(e) => updateLink(index, { name: e.target.value })}
                sx={{ minWidth: 150, flexGrow: 1 }}
              />
              <TextField
                size="small"
                required
                label="Trace ID label"
                value={link.traceIDLabel}
                placeholder={DEFAULT_TRACE_ID_LABEL}
                disabled={isReadonly}
                error={link.traceIDLabel === ''}
                onChange={(e) => updateLink(index, { traceIDLabel: e.target.value })}
                sx={{ minWidth: 150, flexGrow: 1 }}
              />
              <TextField
                size="small"
                required
                fullWidth
                label="URL"
                value={link.url}
                placeholder="https://jaeger.example.com/trace/${traceId}"
                disabled={isReadonly}
                error={urlHelper.error}
                helperText={urlHelper.text}
                onChange={(e) => updateLink(index, { url: e.target.value })}
              />
            </Box>
            {!isReadonly && (
              <IconButton aria-label={`Remove link ${index + 1}`} onClick={() => removeLink(index)}>
                <MinusIcon />
              </IconButton>
            )}
          </Box>
        );
      })}
      {!isReadonly && (
        <Box>
          <Button variant="outlined" size="small" startIcon={<PlusIcon />} onClick={addLink}>
            Add link
          </Button>
        </Box>
      )}
    </Stack>
  );
}
