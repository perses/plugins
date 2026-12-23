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

import type { ThresholdOptions } from '@perses-dev/components';
import type {
  PanelProps,
  LegendSpecOptions,
  SelectionOptions,
  OptionsEditorProps,
  ActionOptions,
} from '@perses-dev/plugin-system';
import type { LogData } from '@perses-dev/spec';

export type LogsTableProps = PanelProps<LogsTableOptions, LogsQueryData>;

export interface LogsQueryData {
  logs?: LogData;
}

export type SortDirection = 'asc' | 'desc';

export type LogsColumnSortMode = 'alphabetical' | 'numeric' | 'timestamp';

export interface LogsColumnDefinition {
  name: string;
  header?: string;
  enableSorting?: boolean;
  sort?: SortDirection;
  sortMode?: LogsColumnSortMode;
  allowWrap?: boolean;
  width?: number;
}

export interface LogsTableOptions {
  legend?: LegendSpecOptions;
  thresholds?: ThresholdOptions;
  allowWrap?: boolean;
  enableDetails?: boolean;
  /** @deprecated Use `columns` instead. Only effective when `columns` is undefined — controls whether the default timestamp column is included. When `columns` is defined, this property is ignored. */
  showTime?: boolean;
  showAll?: boolean;
  columns?: LogsColumnDefinition[];
  selection?: SelectionOptions;
  actions?: ActionOptions;
}

export type LogsTableSettingsEditorProps = OptionsEditorProps<LogsTableOptions>;
