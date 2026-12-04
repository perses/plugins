// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the \"License\");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an \"AS IS\" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import type { FormatOptions } from '@perses-dev/components';
import type { ActionOptions, OptionsEditorProps, SelectionOptions } from '@perses-dev/plugin-system';

/**
 * Format applied when the formatting of the values is enabled in the editor.
 */
export const DEFAULT_FORMAT: FormatOptions = { unit: 'decimal' };

export interface TimeSeriesTableOptions {
  /**
   * Format of the series values. When not set, the values are displayed as returned by the query.
   */
  format?: FormatOptions;
  /**
   * Enable row selection with checkboxes
   */
  selection?: SelectionOptions;
  /**
   * Configure actions that can be executed on selected rows
   */
  actions?: ActionOptions;
}

export type TimeSeriesTableSettingsEditorProps = OptionsEditorProps<TimeSeriesTableOptions>;
