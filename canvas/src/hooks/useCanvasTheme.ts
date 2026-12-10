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

import { useTheme } from '@mui/material';
import { useChartsTheme } from '@perses-dev/components';
import { useMemo } from 'react';

import type { ItemStatus } from '../model';

export interface CanvasTheme {
  palette: string[];
  selection: string;
  connection: string;
  snapHighlight: string;
  background: string;
  divider: string;
  text: string;
  labelBackground: string;
  labelBorder: string;
  labelText: string;
  nodeStroke: string;
  nodeDefaultFill: string;
  /** Colour of each data-reported severity. */
  status: Record<ItemStatus, string>;
  /** Readable text colour on `background`, following the MUI theme's contrast rules. */
  contrastText: (background: string) => string;
}

export function useCanvasTheme(): CanvasTheme {
  const muiTheme = useTheme();
  const chartsTheme = useChartsTheme();
  return useMemo(
    () => ({
      palette: chartsTheme.thresholds.palette,
      selection: muiTheme.palette.warning.main,
      connection: muiTheme.palette.info.main,
      snapHighlight: muiTheme.palette.success.main,
      background: muiTheme.palette.background.paper,
      divider: muiTheme.palette.divider,
      text: muiTheme.palette.text.primary,
      labelBackground: muiTheme.palette.background.paper,
      labelBorder: muiTheme.palette.divider,
      labelText: muiTheme.palette.text.primary,
      nodeStroke: muiTheme.palette.background.paper,
      nodeDefaultFill: muiTheme.palette.primary.main,
      status: {
        ok: muiTheme.palette.success.main,
        info: muiTheme.palette.info.main,
        warning: muiTheme.palette.warning.main,
        error: muiTheme.palette.error.main,
      },
      contrastText: (background: string): string => {
        try {
          return muiTheme.palette.getContrastText(background);
        } catch {
          // getContrastText throws on colours it cannot parse (e.g. 'currentColor' or a CSS variable).
          return muiTheme.palette.text.primary;
        }
      },
    }),
    [muiTheme, chartsTheme],
  );
}
