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

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { useState } from 'react';

import type { SilenceTableOptions } from '../silence-table/silence-table-model';
import { SilenceTableOptionsEditor } from '../silence-table/SilenceTableOptionsEditor';
import type { AlertTableOptions } from './alert-table-model';
import { AlertTableLabelsEditor } from './AlertTableLabelsEditor';
import { AlertTableLinksEditor } from './AlertTableLinksEditor';
import { AlertTableOptionsEditor } from './AlertTableOptionsEditor';

function StatefulAlertEditor({
  initialValue,
  Editor,
  onLatest,
}: {
  initialValue: AlertTableOptions;
  Editor: typeof AlertTableOptionsEditor;
  onLatest: (value: AlertTableOptions) => void;
}): ReactElement {
  const [value, setValue] = useState<AlertTableOptions>(initialValue);
  return (
    <Editor
      value={value}
      onChange={(next) => {
        setValue(next);
        onLatest(next);
      }}
    />
  );
}

describe('AlertTableOptionsEditor', () => {
  it('allows clearing defaultGroupBy to an explicit empty array and hides runbook key when disabled', () => {
    let latest: AlertTableOptions = {};
    render(
      <StatefulAlertEditor
        initialValue={{}}
        Editor={AlertTableOptionsEditor}
        onLatest={(v) => {
          latest = v;
        }}
      />,
    );

    // Runbook annotation key is shown while View runbook is checked
    expect(screen.getByLabelText('Runbook annotation key')).toBeInTheDocument();

    // Unchecking View runbook hides the nested annotation key field
    userEvent.click(screen.getByLabelText('View runbook'));
    expect(screen.queryByLabelText('Runbook annotation key')).not.toBeInTheDocument();
    expect(latest.allowedActions).toEqual(['silence', 'source']);

    // Clearing the default alertname chip preserves [] instead of resetting to undefined
    const deleteIcon = screen.getByTestId('CancelIcon');
    userEvent.click(deleteIcon);
    expect(latest.defaultGroupBy).toEqual([]);
  });
});

describe('AlertTableLabelsEditor', () => {
  it('toggles showLabels and hides Hidden labels input when disabled', () => {
    let latest: AlertTableOptions = {};
    render(
      <StatefulAlertEditor
        initialValue={{ hiddenLabels: ['prometheus'] }}
        Editor={AlertTableLabelsEditor}
        onLatest={(v) => {
          latest = v;
        }}
      />,
    );

    expect(screen.getByLabelText('Hidden labels')).toBeInTheDocument();
    expect(screen.getByText('prometheus')).toBeInTheDocument();

    userEvent.click(screen.getByLabelText('Show labels column'));
    expect(latest.showLabels).toBe(false);
    expect(screen.queryByLabelText('Hidden labels')).not.toBeInTheDocument();

    userEvent.click(screen.getByLabelText('Show labels column'));
    expect(latest.showLabels).toBeUndefined();
    expect(screen.getByLabelText('Hidden labels')).toBeInTheDocument();
  });
});

describe('AlertTableLabelsEditor visible labels', () => {
  it('adds label keys in order without duplicates and unsets the option when cleared', () => {
    let latest: AlertTableOptions = {};
    render(
      <StatefulAlertEditor
        initialValue={{}}
        Editor={AlertTableLabelsEditor}
        onLatest={(v) => {
          latest = v;
        }}
      />,
    );

    const input = screen.getByLabelText('Visible labels');
    userEvent.type(input, 'region{enter}');
    userEvent.type(input, ' cluster {enter}');
    userEvent.type(input, 'region {enter}');
    expect(latest.visibleLabels).toEqual(['region', 'cluster']);
    expect(latest.hiddenLabels).toBeUndefined();

    userEvent.type(input, '{backspace}{backspace}');
    expect(latest.visibleLabels).toBeUndefined();
  });
});

describe('AlertTableLinksEditor', () => {
  it('adds, updates, validates, and removes links without losing rapid controlled edits', () => {
    let latest: AlertTableOptions = {};
    render(
      <StatefulAlertEditor
        initialValue={{}}
        Editor={AlertTableLinksEditor}
        onLatest={(v) => {
          latest = v;
        }}
      />,
    );

    userEvent.click(screen.getByRole('button', { name: 'Add alert link' }));
    expect(screen.getByText('URL is required.')).toBeInTheDocument();

    userEvent.type(screen.getByLabelText('Name'), 'Logs');
    userEvent.type(screen.getByLabelText(/URL/), 'javascript:alert(1)');
    expect(screen.getByText('URL must use http://, https://, or a relative path.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/URL/), {
      target: { value: 'https://logs.example.com/?pod=${labels.pod}' },
    });
    expect(screen.queryByText(/URL must use/)).not.toBeInTheDocument();

    userEvent.click(screen.getByLabelText('Open in new tab'));
    expect(latest.links).toEqual([
      {
        name: 'Logs',
        url: 'https://logs.example.com/?pod=${labels.pod}',
        openNewTab: false,
      },
    ]);

    userEvent.click(screen.getByRole('button', { name: 'Remove link' }));
    expect(latest.links).toBeUndefined();
  });
});

describe('SilenceTableOptionsEditor', () => {
  it('defaults to expire only and lets users opt in to create', () => {
    let latest: SilenceTableOptions = {};
    function Wrapper(): ReactElement {
      const [value, setValue] = useState<SilenceTableOptions>({});
      return (
        <SilenceTableOptionsEditor
          value={value}
          onChange={(next) => {
            setValue(next);
            latest = next;
          }}
        />
      );
    }

    render(<Wrapper />);
    const expireCheckbox = screen.getByLabelText('Expire silence');
    const createCheckbox = screen.getByLabelText('Create silence');

    expect(expireCheckbox).toBeChecked();
    expect(createCheckbox).not.toBeChecked();

    userEvent.click(createCheckbox);
    expect(latest.allowedActions).toEqual(['expire', 'create']);
  });
});
