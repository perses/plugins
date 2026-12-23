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
  Checkbox,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { OptionsEditorGroup } from '@perses-dev/components';
import ArrowDown from 'mdi-material-ui/ArrowDown';
import ArrowUp from 'mdi-material-ui/ArrowUp';
import DeleteIcon from 'mdi-material-ui/Delete';
import PlusIcon from 'mdi-material-ui/Plus';
import type { ReactElement } from 'react';

import type { LogsColumnDefinition, LogsColumnSortMode } from '../model';

const SORT_MODE_LABELS: Record<LogsColumnSortMode, string> = {
  alphabetical: 'Alphabetical',
  numeric: 'Numeric',
  timestamp: 'Timestamp',
};

export interface ColumnEntry {
  id: number;
  column: LogsColumnDefinition;
}

interface ColumnsEditorProps {
  columns: ColumnEntry[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  onUpdate: (index: number, updater: (draft: LogsColumnDefinition) => void) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
}

export function ColumnsEditor({
  columns,
  onAdd,
  onRemove,
  onUpdate,
  onMoveUp,
  onMoveDown,
}: ColumnsEditorProps): ReactElement {
  return (
    <OptionsEditorGroup title="Columns">
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Timestamp and Log line are shown by default. Add columns below to customize which columns are visible and their
        order.
      </Typography>

      {columns.map(({ id, column }, index) => {
        return (
          <Box key={id}>
            {index > 0 && <Divider sx={{ my: 1 }} />}
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2 }}>
              {/* Header row: display name + action buttons */}
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle2">{column.header || column.name || 'New column'}</Typography>
                <Stack direction="row" spacing={0.5}>
                  <IconButton size="small" onClick={() => onMoveUp(index)} aria-label="Move column up">
                    <ArrowUp />
                  </IconButton>
                  <IconButton size="small" onClick={() => onMoveDown(index)} aria-label="Move column down">
                    <ArrowDown />
                  </IconButton>
                  <IconButton size="small" onClick={() => onRemove(index)} aria-label="Delete column">
                    <DeleteIcon />
                  </IconButton>
                </Stack>
              </Stack>

              {/* Name + Header row */}
              <Stack direction="row" spacing={2} sx={{ mb: 1 }}>
                <Box sx={{ flex: 1 }}>
                  <TextField
                    label="Column name"
                    value={column.name}
                    onChange={(e) =>
                      onUpdate(index, (draft) => {
                        draft.name = e.target.value;
                      })
                    }
                    size="small"
                    fullWidth
                    helperText="Use 'timestamp', 'line', or a label key"
                  />
                </Box>
                <Box sx={{ flex: 1 }}>
                  <TextField
                    label="Header"
                    value={column.header ?? ''}
                    onChange={(e) => {
                      onUpdate(index, (draft) => {
                        draft.header = e.target.value || undefined;
                      });
                    }}
                    placeholder={column.name || 'Column header'}
                    size="small"
                    fullWidth
                  />
                </Box>
              </Stack>

              {/* Enable sorting checkbox */}
              <FormControlLabel
                control={
                  <Checkbox
                    checked={column.enableSorting !== false}
                    onChange={(e) => {
                      onUpdate(index, (draft) => {
                        draft.enableSorting = e.target.checked ? undefined : false;
                      });
                    }}
                    size="small"
                  />
                }
                label="Enable sorting"
              />

              {/* Sort mode + Default sort row */}
              <Stack direction="row" spacing={2} sx={{ mt: 1 }}>
                <Box sx={{ flex: 1 }}>
                  <TextField
                    select
                    label="Sort mode"
                    value={column.sortMode ?? 'alphabetical'}
                    onChange={(e) => {
                      onUpdate(index, (draft) => {
                        draft.sortMode = e.target.value as LogsColumnSortMode;
                      });
                    }}
                    size="small"
                    fullWidth
                  >
                    {Object.entries(SORT_MODE_LABELS).map(([value, label]) => (
                      <MenuItem key={value} value={value}>
                        {label}
                      </MenuItem>
                    ))}
                  </TextField>
                </Box>
                <Box sx={{ flex: 1 }}>
                  <TextField
                    select
                    label="Default sort"
                    value={column.sort ?? ''}
                    onChange={(e) => {
                      onUpdate(index, (draft) => {
                        draft.sort = (e.target.value as 'asc' | 'desc') || undefined;
                      });
                    }}
                    size="small"
                    fullWidth
                  >
                    <MenuItem value="">None</MenuItem>
                    <MenuItem value="asc">Ascending</MenuItem>
                    <MenuItem value="desc">Descending</MenuItem>
                  </TextField>
                </Box>
              </Stack>

              <Stack direction="row" spacing={2} alignItems="center" sx={{ mt: 1 }}>
                <TextField
                  label="Width (px)"
                  type="number"
                  value={column.width ?? ''}
                  onChange={(e) =>
                    onUpdate(index, (draft) => {
                      const width = parseInt(e.target.value, 10);
                      draft.width = width > 0 ? width : undefined;
                    })
                  }
                  size="small"
                  sx={{ width: 120 }}
                  placeholder="auto"
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={column.allowWrap ?? false}
                      onChange={(e) =>
                        onUpdate(index, (draft) => {
                          draft.allowWrap = e.target.checked || undefined;
                        })
                      }
                      size="small"
                    />
                  }
                  label="Wrap content"
                />
              </Stack>
            </Box>
          </Box>
        );
      })}

      <Button variant="outlined" startIcon={<PlusIcon />} onClick={onAdd} sx={{ mt: 1 }}>
        Add column
      </Button>
    </OptionsEditorGroup>
  );
}
