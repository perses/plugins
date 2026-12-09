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

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';

import { PrometheusDatasourceEditor } from './PrometheusDatasourceEditor';
import type { PrometheusDatasourceSpec, PrometheusExemplarLinkSpec } from './types';

const link: PrometheusExemplarLinkSpec = {
  name: 'Jaeger',
  url: 'http://localhost:16686/trace/${traceId}',
  traceIDLabel: 'trace_id',
};

// The HTTP settings of the editor are bound to the form of the datasource.
function FormWrapper({ children }: { children: ReactNode }): ReactElement {
  const form = useForm();
  return <FormProvider {...form}>{children}</FormProvider>;
}

describe('PrometheusDatasourceEditor exemplars', () => {
  const onChange = vi.fn();

  const renderEditor = (value: PrometheusDatasourceSpec): void => {
    render(<PrometheusDatasourceEditor value={value} onChange={onChange} />, { wrapper: FormWrapper });
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not show the links editor when exemplars are disabled without links', () => {
    renderEditor({ directUrl: 'http://localhost:9090' });
    expect(screen.queryByRole('button', { name: 'Add link' })).not.toBeInTheDocument();
  });

  it('removes the exemplars section when disabling exemplars without links', () => {
    renderEditor({ directUrl: 'http://localhost:9090', exemplars: { enable: true } });
    userEvent.click(screen.getByRole('checkbox', { name: 'Enable exemplars' }));
    expect(onChange).toHaveBeenCalledWith({ directUrl: 'http://localhost:9090', exemplars: undefined });
  });

  it('keeps the links when disabling exemplars', () => {
    renderEditor({ directUrl: 'http://localhost:9090', exemplars: { enable: true, links: [link] } });
    userEvent.click(screen.getByRole('checkbox', { name: 'Enable exemplars' }));
    expect(onChange).toHaveBeenCalledWith({
      directUrl: 'http://localhost:9090',
      exemplars: { enable: false, links: [link] },
    });
  });

  it('keeps the links editable while exemplars are disabled', () => {
    const draft: PrometheusExemplarLinkSpec = { url: '', traceIDLabel: 'trace_id' };
    renderEditor({ directUrl: 'http://localhost:9090', exemplars: { enable: false, links: [draft] } });

    expect(screen.getByText(/Exemplars are disabled: these links are kept but not used/)).toBeInTheDocument();
    const url = within(screen.getByRole('group', { name: 'Link 1' })).getByRole('textbox', { name: 'URL' });
    expect(url).toBeInvalid();

    userEvent.type(url, '/');
    expect(onChange).toHaveBeenLastCalledWith({
      directUrl: 'http://localhost:9090',
      exemplars: { enable: false, links: [{ url: '/', traceIDLabel: 'trace_id' }] },
    });
  });

  it('removes the exemplars section when the last link is removed while exemplars are disabled', () => {
    renderEditor({ directUrl: 'http://localhost:9090', exemplars: { enable: false, links: [link] } });
    userEvent.click(screen.getByRole('button', { name: 'Remove link 1' }));
    expect(onChange).toHaveBeenLastCalledWith({ directUrl: 'http://localhost:9090', exemplars: undefined });
  });

  it('restores the links when exemplars are turned off then on again', () => {
    function StatefulEditor(): ReactElement {
      const [value, setValue] = useState<PrometheusDatasourceSpec>({
        directUrl: 'http://localhost:9090',
        exemplars: { enable: true, links: [link] },
      });
      return (
        <PrometheusDatasourceEditor
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
        />
      );
    }
    render(<StatefulEditor />, { wrapper: FormWrapper });

    const toggle = screen.getByRole('checkbox', { name: 'Enable exemplars' });
    userEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    userEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith({
      directUrl: 'http://localhost:9090',
      exemplars: { enable: true, links: [link] },
    });
    expect(within(screen.getByRole('group', { name: 'Link 1' })).getByRole('textbox', { name: 'URL' })).toHaveValue(
      link.url,
    );
    expect(screen.queryByText(/these links are kept but not used/)).not.toBeInTheDocument();
  });

  it('adds and removes links in the exemplars section', () => {
    renderEditor({ directUrl: 'http://localhost:9090', exemplars: { enable: true, links: [link] } });

    userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(onChange).toHaveBeenLastCalledWith({
      directUrl: 'http://localhost:9090',
      exemplars: { enable: true, links: [link, { url: '', traceIDLabel: 'trace_id' }] },
    });

    userEvent.click(screen.getByRole('button', { name: 'Remove link 1' }));
    expect(onChange).toHaveBeenLastCalledWith({
      directUrl: 'http://localhost:9090',
      exemplars: { enable: true },
    });
  });
});
