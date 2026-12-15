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

// This component only depends on the differences it is given: it works for the items of any datasource.
import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import MagnifyPlusIcon from 'mdi-material-ui/MagnifyPlusOutline';
import type { ReactElement } from 'react';

import type { AttributeDifference } from './compare';

export interface DifferenceListProps {
  differences: AttributeDifference[];
  /** Names of the selection and of the baseline, e.g. "Slowest 10%" and "Other spans". */
  selectedLabel: string;
  baselineLabel: string;
  /** Keeps the items with a value. Without it, values can not be filtered. */
  onFilter?: (attribute: string, value: string) => void;
}

function Bar({ share, color, label }: { share: number; color: string; label: string }): ReactElement {
  return (
    <Stack direction="row" alignItems="center" spacing={1}>
      <Box sx={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: 'action.hover' }} aria-label={label}>
        <Box sx={{ width: `${share * 100}%`, height: '100%', borderRadius: 3, backgroundColor: color }} />
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ width: 44, textAlign: 'right' }}>
        {Math.round(share * 100)}%
      </Typography>
    </Stack>
  );
}

/**
 * DifferenceList lists the values of attributes that tell a selection of items apart from a baseline, e.g. the
 * slowest spans from the other ones: the share of each group with the value, the most telling first.
 */
export function DifferenceList(props: DifferenceListProps): ReactElement {
  const { differences, selectedLabel, baselineLabel, onFilter } = props;
  if (differences.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
        No value is more frequent in the selection than in the baseline.
      </Typography>
    );
  }
  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={2}>
        <Typography variant="caption" sx={{ color: 'error.main' }}>
          ■ {selectedLabel}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          ■ {baselineLabel}
        </Typography>
      </Stack>
      {differences.map((difference) => (
        <Stack
          key={`${difference.attribute}=${difference.value}`}
          direction="row"
          alignItems="center"
          spacing={1}
          sx={{ borderBottom: 1, borderColor: 'divider', pb: 0.5 }}
        >
          <Box sx={{ width: '40%', minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary" noWrap component="div" title={difference.attribute}>
              {difference.attribute}
            </Typography>
            <Typography variant="body2" noWrap title={difference.value}>
              {difference.value === '' ? '(empty)' : difference.value}
            </Typography>
          </Box>
          <Box sx={{ flex: 1 }}>
            <Bar share={difference.selectedShare} color="error.main" label={`${selectedLabel} with the value`} />
            <Bar share={difference.baselineShare} color="text.disabled" label={`${baselineLabel} with the value`} />
          </Box>
          {onFilter ? (
            <Tooltip title="Filter for">
              <IconButton
                size="small"
                aria-label={`Filter for ${difference.attribute} = ${difference.value}`}
                onClick={() => onFilter(difference.attribute, difference.value)}
              >
                <MagnifyPlusIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          ) : null}
        </Stack>
      ))}
    </Stack>
  );
}
