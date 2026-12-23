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
import isEqual from 'lodash/isEqual';
import type { ReactElement } from 'react';
import { useState } from 'react';

import type { ColumnEntry } from './components/ColumnsEditor';
import { ColumnsEditor } from './components/ColumnsEditor';
import type { LogsColumnDefinition, LogsTableOptions } from './model';

interface EditorColumns {
  source: LogsTableOptions['columns'];
  entries: ColumnEntry[];
  nextId: number;
}

function reconcileColumns(source: EditorColumns['source'], previous?: EditorColumns): EditorColumns {
  // The host may return cloned options after an edit rather than the original objects.
  if (source && previous && isEqual(source, previous.source)) {
    const entries = source.map((column, index) => ({ id: previous.entries[index]!.id, column }));
    return { ...previous, source, entries };
  }

  const ids = new Map(previous?.entries.map(({ column, id }) => [column, id]));
  let nextId = previous?.nextId ?? 0;
  const entries = (source ?? []).map((column) => {
    const id = ids.get(column) ?? nextId++;
    ids.delete(column);
    return { id, column };
  });
  return { source, entries, nextId };
}

export function LogsTableColumnsEditor({ value, onChange }: OptionsEditorProps<LogsTableOptions>): ReactElement {
  const [editor, setEditor] = useState(() => reconcileColumns(value.columns));
  if (editor.source !== value.columns) {
    setEditor(reconcileColumns(value.columns, editor));
  }

  function updateColumns(recipe: (draft: Omit<EditorColumns, 'source'>) => void): void {
    const next = produce(editor, (draft) => {
      recipe(draft);
    });
    // IDs follow editor rows through edits and moves, but are never saved in panel options.
    const columns = next.entries.map(({ column }) => column);
    setEditor({ ...next, source: columns });
    onChange({ ...value, columns });
  }

  function handleAddColumn(): void {
    updateColumns((draft) => {
      if (draft.entries.length === 0) {
        draft.entries.push(
          {
            id: draft.nextId++,
            column: { name: 'timestamp', header: 'Timestamp', sortMode: 'timestamp', sort: 'desc' },
          },
          { id: draft.nextId++, column: { name: 'line', header: 'Log line', allowWrap: true, enableSorting: false } },
        );
      } else {
        draft.entries.push({ id: draft.nextId++, column: { name: '' } });
      }
    });
  }

  function handleUpdateColumn(index: number, updater: (draft: LogsColumnDefinition) => void): void {
    updateColumns(({ entries }) => {
      const entry = entries[index];
      if (entry) updater(entry.column);
    });
  }

  function moveColumn(index: number, offset: -1 | 1): void {
    const target = index + offset;
    if (target < 0 || target >= editor.entries.length) return;

    updateColumns(({ entries }) => {
      const [entry] = entries.splice(index, 1);
      if (entry) entries.splice(target, 0, entry);
    });
  }

  return (
    <ColumnsEditor
      columns={editor.entries}
      onAdd={handleAddColumn}
      onRemove={(index) => updateColumns(({ entries }) => entries.splice(index, 1))}
      onUpdate={handleUpdateColumn}
      onMoveUp={(index) => moveColumn(index, -1)}
      onMoveDown={(index) => moveColumn(index, 1)}
    />
  );
}
