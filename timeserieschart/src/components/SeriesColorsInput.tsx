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

import { Button, IconButton, MenuItem, Stack, TextField, ToggleButton, Tooltip } from '@mui/material';
import { OptionsColorPicker } from '@perses-dev/components';
import { produce } from 'immer';
import DeleteIcon from 'mdi-material-ui/DeleteOutline';
import AddIcon from 'mdi-material-ui/Plus';
import { useState } from 'react';
import type { ReactElement } from 'react';

import type { SeriesColor, SeriesColorMatcher } from '../time-series-chart-model';
import { getCachedRegex } from '../utils/series-color-matcher';

export const DEFAULT_COLOR_VALUE = '#555';

const DEFAULT_NAME_MATCHER: SeriesColorMatcher = { type: 'name', value: '' };
const DEFAULT_LABEL_MATCHER: SeriesColorMatcher = { type: 'label', name: '', value: '' };

interface SeriesColorsInputProps {
  value: SeriesColor[];
  onChange: (seriesColors: SeriesColor[]) => void;
}

export function SeriesColorsInput({ value, onChange }: SeriesColorsInputProps): ReactElement {
  // Stable row keys so deleting a row doesn't shift input state to its neighbours.
  const [rowIds, setRowIds] = useState(() => ({
    ids: value.map((_, i) => i),
    nextId: value.length,
  }));
  if (rowIds.ids.length !== value.length) {
    const ids = rowIds.ids.slice(0, value.length);
    let nextId = rowIds.nextId;
    while (ids.length < value.length) {
      ids.push(nextId++);
    }
    setRowIds({ ids, nextId });
  }

  const updateSeriesColor = (i: number, updater: (seriesColor: SeriesColor) => void): void => {
    onChange(
      produce(value, (draft) => {
        const seriesColor = draft[i];
        if (seriesColor) {
          updater(seriesColor);
        }
      }),
    );
  };

  const handleMatcherTypeChange = (i: number, type: SeriesColorMatcher['type']): void => {
    updateSeriesColor(i, (seriesColor) => {
      seriesColor.matcher = type === 'name' ? { ...DEFAULT_NAME_MATCHER } : { ...DEFAULT_LABEL_MATCHER };
    });
  };

  const handleAddRow = (): void => {
    setRowIds(({ ids, nextId }) => ({ ids: [...ids, nextId], nextId: nextId + 1 }));
    onChange(
      produce(value, (draft) => {
        draft.push({ matcher: { ...DEFAULT_NAME_MATCHER }, colorValue: DEFAULT_COLOR_VALUE });
      }),
    );
  };

  const handleDeleteRow = (i: number): void => {
    setRowIds((previous) => ({ ...previous, ids: previous.ids.filter((_, index) => index !== i) }));
    onChange(
      produce(value, (draft) => {
        draft.splice(i, 1);
      }),
    );
  };

  return (
    <Stack spacing={1} sx={{ flexGrow: 1, minWidth: '300px' }}>
      {value.map((seriesColor, i) => {
        const { matcher } = seriesColor;
        const invalidRegex =
          matcher.type === 'name' &&
          matcher.regex &&
          matcher.value.length > 0 &&
          getCachedRegex(matcher.value) === null;
        return (
          <Stack
            key={rowIds.ids[i]}
            direction="row"
            alignItems="center"
            spacing={1}
            sx={{ flexWrap: 'nowrap', maxWidth: '430px' }}
          >
            <TextField
              select
              label="Match by"
              size="small"
              value={matcher.type}
              onChange={(e) => handleMatcherTypeChange(i, e.target.value as SeriesColorMatcher['type'])}
              sx={{ minWidth: '90px' }}
            >
              <MenuItem value="name">Name</MenuItem>
              <MenuItem value="label">Label</MenuItem>
            </TextField>

            {matcher.type === 'name' ? (
              <>
                <TextField
                  label="Name"
                  size="small"
                  value={matcher.value}
                  error={Boolean(invalidRegex)}
                  helperText={invalidRegex ? 'Invalid or unsupported RE2 expression' : undefined}
                  onChange={(e) =>
                    updateSeriesColor(i, (o) => {
                      if (o.matcher.type === 'name') o.matcher.value = e.target.value;
                    })
                  }
                  sx={{ flexGrow: 1, flexBasis: 0 }}
                />
                <Tooltip title="Match the series name using RE2 regular expression syntax" placement="top">
                  <ToggleButton
                    value="regex"
                    size="small"
                    selected={matcher.regex ?? false}
                    onChange={() =>
                      updateSeriesColor(i, (o) => {
                        if (o.matcher.type === 'name') o.matcher.regex = !o.matcher.regex;
                      })
                    }
                    aria-label="match name as regular expression"
                  >
                    .*
                  </ToggleButton>
                </Tooltip>
              </>
            ) : (
              <>
                <TextField
                  label="Label"
                  size="small"
                  value={matcher.name}
                  onChange={(e) =>
                    updateSeriesColor(i, (o) => {
                      if (o.matcher.type === 'label') o.matcher.name = e.target.value;
                    })
                  }
                  sx={{ flexGrow: 1, flexBasis: 0 }}
                />
                <TextField
                  label="Value"
                  size="small"
                  value={matcher.value}
                  onChange={(e) =>
                    updateSeriesColor(i, (o) => {
                      if (o.matcher.type === 'label') o.matcher.value = e.target.value;
                    })
                  }
                  sx={{ flexGrow: 1, flexBasis: 0 }}
                />
              </>
            )}

            <OptionsColorPicker
              label={`series color ${i + 1}`}
              color={seriesColor.colorValue || DEFAULT_COLOR_VALUE}
              onColorChange={(color) => updateSeriesColor(i, (o) => (o.colorValue = color))}
            />
            <IconButton size="small" onClick={() => handleDeleteRow(i)} aria-label={`delete series color ${i + 1}`}>
              <DeleteIcon />
            </IconButton>
          </Stack>
        );
      })}
      <Button variant="text" startIcon={<AddIcon />} onClick={handleAddRow} sx={{ alignSelf: 'flex-start' }}>
        Add Series Color
      </Button>
    </Stack>
  );
}
