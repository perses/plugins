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
  Divider,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { OptionsEditorGroup } from '@perses-dev/components';
import type { OptionsEditorProps } from '@perses-dev/plugin-system';
import { produce } from 'immer';
import DeleteIcon from 'mdi-material-ui/Delete';
import PlusIcon from 'mdi-material-ui/Plus';
import type { ReactElement } from 'react';
import { useCallback, useState } from 'react';

import type { AlertLink, AlertTableOptions } from './alert-table-model';
import { isSafeUrl } from './alert-table-model';

const LEADING_PLACEHOLDER_RE = /^\$(?:\{[^}]+\}|[a-zA-Z0-9_]+)/;
const ANY_PLACEHOLDER_RE = /\$(?:\{[^}]+\}|[a-zA-Z0-9_]+)/g;

function getLinkUrlError(url: string): string | undefined {
  const trimmed = url.trim();
  if (!trimmed) {
    return 'URL is required.';
  }
  const sample = trimmed.replace(LEADING_PLACEHOLDER_RE, 'https://example.com').replace(ANY_PLACEHOLDER_RE, 'value');
  if (!isSafeUrl(sample)) {
    return 'URL must use http://, https://, or a relative path.';
  }
  return undefined;
}

function AlertLinkEntry({
  link,
  index,
  onUpdate,
  onRemove,
}: {
  link: AlertLink;
  index: number;
  onUpdate: (index: number, updater: (draft: AlertLink) => void) => void;
  onRemove: (index: number) => void;
}): ReactElement {
  const urlError = getLinkUrlError(link.url);

  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Typography variant="subtitle2">{link.name || 'New link'}</Typography>
          <IconButton size="small" onClick={() => onRemove(index)} aria-label="Remove link">
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Stack>
        <TextField
          size="small"
          fullWidth
          label="Name"
          value={link.name}
          placeholder="Link label"
          onChange={(event) => {
            const nextName = event.target.value;
            onUpdate(index, (draft) => {
              draft.name = nextName;
            });
          }}
        />
        <TextField
          size="small"
          fullWidth
          required
          label="URL"
          value={link.url}
          placeholder="https://example.com/explore?pod=${labels.pod}"
          error={Boolean(urlError)}
          helperText={urlError}
          onChange={(event) => {
            const nextUrl = event.target.value;
            onUpdate(index, (draft) => {
              draft.url = nextUrl;
            });
          }}
        />
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={link.openNewTab ?? true}
              onChange={(event) => {
                const nextOpenNewTab = event.target.checked;
                onUpdate(index, (draft) => {
                  draft.openNewTab = nextOpenNewTab;
                });
              }}
            />
          }
          label="Open in new tab"
        />
      </Stack>
    </Box>
  );
}

export function AlertTableLinksEditor(props: OptionsEditorProps<AlertTableOptions>): ReactElement {
  const { value, onChange } = props;
  const links = value.links ?? [];

  const [linkIds, setLinkIds] = useState(() => ({
    ids: links.map((_, index) => index),
    nextId: links.length,
  }));

  const currentIds =
    linkIds.ids.length >= links.length
      ? linkIds.ids
      : [
          ...linkIds.ids,
          ...Array.from({ length: links.length - linkIds.ids.length }, (_, offset) => linkIds.nextId + offset),
        ];
  if (linkIds.ids.length < links.length) {
    setLinkIds({
      ids: currentIds,
      nextId: linkIds.nextId + (links.length - linkIds.ids.length),
    });
  }

  const keyedLinks = links.map((link, index) => ({
    id: currentIds[index]!,
    link,
    index,
  }));

  const handleAddLink = useCallback((): void => {
    setLinkIds(({ ids, nextId }) => ({ ids: [...ids.slice(0, links.length), nextId], nextId: nextId + 1 }));
    onChange(
      produce(value, (draft) => {
        if (!draft.links) draft.links = [];
        draft.links.push({ name: '', url: '', openNewTab: true });
      }),
    );
  }, [value, onChange, links.length]);

  const handleRemoveLink = useCallback(
    (index: number): void => {
      setLinkIds((previous) => ({ ...previous, ids: previous.ids.filter((_, i) => i !== index) }));
      onChange(
        produce(value, (draft) => {
          draft.links?.splice(index, 1);
          if (draft.links?.length === 0) {
            draft.links = undefined;
          }
        }),
      );
    },
    [value, onChange],
  );

  const handleUpdateLink = useCallback(
    (index: number, updater: (draft: AlertLink) => void): void => {
      onChange(
        produce(value, (draft) => {
          const link = draft.links?.[index];
          if (link) {
            updater(link);
          }
        }),
      );
    },
    [value, onChange],
  );

  return (
    <OptionsEditorGroup title="Alert Links">
      <Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">
          Configure per-alert links shown in each alert row&apos;s links menu and expanded alert details. Supports{' '}
          <code>{'${sourceURL}'}</code>, <code>{'${alertname}'}</code>, <code>{'${labels.<key>}'}</code>,{' '}
          <code>{'${annotations.<key>}'}</code>, and dashboard <code>$variables</code>. To customize the label or tab
          behavior of Runbook or Source, disable the corresponding built-in action under General.
        </Typography>
        {links.length === 0 && (
          <Typography variant="body2" color="text.secondary" fontStyle="italic">
            No alert links configured.
          </Typography>
        )}
        {keyedLinks.map(({ id, link, index }) => (
          <Box key={id}>
            {index > 0 && <Divider sx={{ mb: 2 }} />}
            <AlertLinkEntry link={link} index={index} onUpdate={handleUpdateLink} onRemove={handleRemoveLink} />
          </Box>
        ))}
        <Button variant="outlined" size="small" startIcon={<PlusIcon />} onClick={handleAddLink}>
          Add alert link
        </Button>
      </Stack>
    </OptionsEditorGroup>
  );
}
