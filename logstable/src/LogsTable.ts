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

import type { PanelPlugin } from '@perses-dev/plugin-system';

import { LogsTableColumnsEditor } from './LogsTableColumnsEditor';
import { LogsTableComponent } from './LogsTableComponent';
import { LogsTableCsvExportAction } from './LogsTableCsvExportAction';
import { LogsTableExportAction } from './LogsTableExportAction';
import { LogsTableItemSelectionActionsEditor } from './LogsTableItemSelectionActionsEditor';
import { LogsTableSettingsEditor } from './LogsTableSettingsEditor';
import type { LogsTableOptions, LogsTableProps } from './model';

export const LogsTable: PanelPlugin<LogsTableOptions, LogsTableProps> = {
  PanelComponent: LogsTableComponent,
  panelOptionsEditorComponents: [
    { label: 'Settings', content: LogsTableSettingsEditor },
    { label: 'Columns', content: LogsTableColumnsEditor },
    { label: 'Item Actions', content: LogsTableItemSelectionActionsEditor },
  ],
  supportedQueryTypes: ['LogQuery'],
  createInitialOptions: () => ({
    allowWrap: true,
    enableDetails: true,
  }),
  actions: [
    { component: LogsTableExportAction, location: 'header' },
    { component: LogsTableCsvExportAction, location: 'header' },
  ],
};
