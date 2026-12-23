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

import type { OptionsEditorProps } from '@perses-dev/plugin-system';
import { produce } from 'immer';
import type { ReactElement } from 'react';
import { useCallback } from 'react';

import { ColumnsEditor } from './components/ColumnsEditor';
import type { LogsColumnDefinition, LogsTableOptions } from './model';

export function LogsTableColumnsEditor(props: OptionsEditorProps<LogsTableOptions>): ReactElement {
  const { value, onChange } = props;
  const columns = value.columns ?? [];

  const updateColumns = useCallback(
    (recipe: (draft: LogsColumnDefinition[]) => void) => {
      onChange(
        produce(value, (draft) => {
          if (!draft.columns) draft.columns = [];
          recipe(draft.columns);
        }),
      );
    },
    [value, onChange],
  );

  const handleAddColumn = useCallback(() => {
    updateColumns((cols) => {
      if (cols.length === 0) {
        cols.push(
          { name: 'timestamp', header: 'Timestamp', sortMode: 'timestamp', sort: 'desc' },
          { name: 'line', header: 'Log line', allowWrap: true, enableSorting: false },
        );
      } else {
        cols.push({ name: '' });
      }
    });
  }, [updateColumns]);

  const handleRemoveColumn = useCallback(
    (index: number) => updateColumns((cols) => cols.splice(index, 1)),
    [updateColumns],
  );

  const handleUpdateColumn = useCallback(
    (index: number, updater: (draft: LogsColumnDefinition) => void) => {
      updateColumns((cols) => {
        if (cols[index]) updater(cols[index]);
      });
    },
    [updateColumns],
  );

  const handleMoveUp = useCallback(
    (index: number) => {
      if (index <= 0) return;
      updateColumns((cols) => {
        const [item] = cols.splice(index, 1);
        if (item) cols.splice(index - 1, 0, item);
      });
    },
    [updateColumns],
  );

  const handleMoveDown = useCallback(
    (index: number) => {
      if (index >= columns.length - 1) return;
      updateColumns((cols) => {
        const [item] = cols.splice(index, 1);
        if (item) cols.splice(index + 1, 0, item);
      });
    },
    [updateColumns, columns.length],
  );

  return (
    <ColumnsEditor
      columns={columns}
      onAdd={handleAddColumn}
      onRemove={handleRemoveColumn}
      onUpdate={handleUpdateColumn}
      onMoveUp={handleMoveUp}
      onMoveDown={handleMoveDown}
    />
  );
}
