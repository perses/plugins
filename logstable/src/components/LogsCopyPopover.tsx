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

import { Box, Button, ButtonGroup, Popover } from '@mui/material';
import type { ReactElement } from 'react';

export type CopyFormat = 'full' | 'message' | 'json';

const COPY_FORMATS: Record<CopyFormat, { label: string; minWidth: string }> = {
  full: { label: 'Full', minWidth: '52px' },
  message: { label: 'Message', minWidth: '74px' },
  json: { label: 'JSON', minWidth: '52px' },
};

interface LogsCopyPopoverProps {
  anchor: { x: number; y: number } | null;
  format: CopyFormat;
  count: number;
  onClose: () => void;
  onCopy: (format: CopyFormat) => void;
}

export function LogsCopyPopover({ anchor, format, count, onClose, onCopy }: LogsCopyPopoverProps): ReactElement {
  return (
    <Popover
      open={Boolean(anchor)}
      anchorReference="anchorPosition"
      anchorPosition={anchor ? { top: anchor.y, left: anchor.x } : undefined}
      onClose={onClose}
      disableScrollLock
      disableAutoFocus
      disableRestoreFocus
      disableEnforceFocus
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      slotProps={{
        paper: {
          sx: { px: 2, py: 1.5, borderRadius: 2, pointerEvents: 'auto' },
        },
      }}
      sx={{ pointerEvents: 'none' }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Box
          sx={{
            fontSize: '14px',
            color: 'text.primary',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          ✓ Copied {count} {count === 1 ? 'log' : 'logs'} as{' '}
          <Box component="span" sx={{ color: 'primary.main', minWidth: '60px', display: 'inline-block' }}>
            {COPY_FORMATS[format].label}
          </Box>
        </Box>
        <ButtonGroup size="small" variant="outlined">
          {(Object.keys(COPY_FORMATS) as CopyFormat[]).map((option) => {
            const { label, minWidth } = COPY_FORMATS[option];
            const active = option === format;
            return (
              <Button
                key={option}
                onClick={() => onCopy(option)}
                sx={{
                  fontSize: '12px',
                  textTransform: 'none',
                  minWidth,
                  fontWeight: active ? 600 : 400,
                  bgcolor: active ? 'action.selected' : 'transparent',
                }}
              >
                {label}
              </Button>
            );
          })}
        </ButtonGroup>
      </Box>
    </Popover>
  );
}
