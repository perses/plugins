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

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ExemplarLinksEditor } from './ExemplarLinksEditor';
import type { PrometheusExemplarLinkSpec } from './types';

const jaeger: PrometheusExemplarLinkSpec = {
  name: 'Jaeger',
  url: 'http://localhost:16686/trace/${traceId}',
  traceIDLabel: 'trace_id',
};
const tempo: PrometheusExemplarLinkSpec = {
  url: 'https://tempo.example.com/trace/${traceId}',
  traceIDLabel: 'traceID',
};

describe('ExemplarLinksEditor', () => {
  const onChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the configured links', () => {
    render(<ExemplarLinksEditor value={[jaeger, tempo]} onChange={onChange} />);

    const first = within(screen.getByRole('group', { name: 'Link 1' }));
    expect(first.getByRole('textbox', { name: 'Name' })).toHaveValue('Jaeger');
    expect(first.getByRole('textbox', { name: 'URL' })).toHaveValue('http://localhost:16686/trace/${traceId}');
    expect(first.getByRole('textbox', { name: 'Trace ID label' })).toHaveValue('trace_id');

    const second = within(screen.getByRole('group', { name: 'Link 2' }));
    expect(second.getByRole('textbox', { name: 'Name' })).toHaveValue('');
    expect(second.getByRole('textbox', { name: 'Trace ID label' })).toHaveValue('traceID');
  });

  it('adds a link with the default trace ID label', () => {
    render(<ExemplarLinksEditor value={undefined} onChange={onChange} />);
    userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(onChange).toHaveBeenCalledWith([{ url: '', traceIDLabel: 'trace_id' }]);
  });

  it('updates a field of a link without touching the others', () => {
    render(<ExemplarLinksEditor value={[jaeger, tempo]} onChange={onChange} />);
    const second = within(screen.getByRole('group', { name: 'Link 2' }));
    fireEvent.change(second.getByRole('textbox', { name: 'Name' }), { target: { value: 'Tempo' } });
    expect(onChange).toHaveBeenCalledWith([jaeger, { ...tempo, name: 'Tempo' }]);
  });

  it('leaves an empty name out of the spec', () => {
    render(<ExemplarLinksEditor value={[jaeger]} onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith([{ url: jaeger.url, traceIDLabel: jaeger.traceIDLabel }]);
  });

  it('removes a link, and the whole list with the last one', () => {
    const { rerender } = render(<ExemplarLinksEditor value={[jaeger, tempo]} onChange={onChange} />);
    userEvent.click(screen.getByRole('button', { name: 'Remove link 1' }));
    expect(onChange).toHaveBeenLastCalledWith([tempo]);

    rerender(<ExemplarLinksEditor value={[tempo]} onChange={onChange} />);
    userEvent.click(screen.getByRole('button', { name: 'Remove link 1' }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('flags the required fields left empty', () => {
    render(<ExemplarLinksEditor value={[{ url: '', traceIDLabel: '' }]} onChange={onChange} />);
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeInvalid();
    expect(screen.getByRole('textbox', { name: 'Trace ID label' })).toBeInvalid();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeValid();
  });

  it('flags a URL with an unsafe scheme', () => {
    render(
      <ExemplarLinksEditor
        value={[{ url: 'javascript:alert(document.domain)//${traceId}', traceIDLabel: 'trace_id' }]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeInvalid();
    expect(screen.getByText(/Only http, https and relative URLs/)).toBeInTheDocument();
  });

  it('does not report an unparsable template as an unsafe scheme', () => {
    // The port is only a number once the variable is replaced.
    render(
      <ExemplarLinksEditor
        value={[{ url: 'https://tempo:${port}/trace/${traceId}', traceIDLabel: 'trace_id' }]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeValid();
    expect(screen.queryByText(/Only http, https and relative URLs/)).not.toBeInTheDocument();
    expect(screen.queryByText(/cannot be parsed|may not be valid/)).not.toBeInTheDocument();
  });

  it.each([
    ['the end of the host', 'https://tempo.${domain}/trace/${traceId}'],
    ['several labels of the host', 'https://jaeger.${cluster}.${baseDomain}/trace/${traceId}'],
    ['the whole host', 'https://${host}/trace/${traceId}'],
  ])('does not warn when a variable gives %s', (_case, url) => {
    render(<ExemplarLinksEditor value={[{ url, traceIDLabel: 'trace_id' }]} onChange={onChange} />);
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeValid();
    expect(screen.queryByText(/cannot be parsed|may not be valid/)).not.toBeInTheDocument();
  });

  it('only says a URL may not be valid when a combination of its variables is not covered', () => {
    // The end of the host needs a letter and the port a number: no single sample value fits both.
    render(
      <ExemplarLinksEditor
        value={[{ url: 'https://tempo.${domain}:${port}/trace/${traceId}', traceIDLabel: 'trace_id' }]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeValid();
    expect(screen.getByText('The URL may not be valid once its variables are replaced')).toBeInTheDocument();
  });

  it('works on browsers without URL.canParse', () => {
    // Mocked rather than deleted: in jsdom, URL.canParse is inherited, so `delete URL.canParse` leaves it in place.
    const canParse = vi.spyOn(URL, 'canParse').mockImplementation(() => {
      throw new TypeError('URL.canParse is not a function'); // as on a browser that predates it (e.g. Safari 16)
    });
    try {
      render(<ExemplarLinksEditor value={[jaeger]} onChange={onChange} />);
      expect(screen.getByRole('textbox', { name: 'URL' })).toBeValid();
    } finally {
      canParse.mockRestore();
    }
  });

  it.each([
    ['a port out of range', 'https://tempo:99999/trace/${traceId}'],
    ['a space in the host', 'https://jaeger example.com/trace/${traceId}'],
  ])('warns when the URL cannot be parsed: %s', (_case, url) => {
    render(<ExemplarLinksEditor value={[{ url, traceIDLabel: 'trace_id' }]} onChange={onChange} />);
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeValid();
    expect(screen.getByText('The URL cannot be parsed: the link will not be shown')).toBeInTheDocument();
  });

  it('warns when a relative URL does not start with /', () => {
    const { rerender } = render(
      <ExemplarLinksEditor
        value={[{ url: 'jaeger.example.com/trace/${traceId}', traceIDLabel: 'trace_id' }]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeValid();
    expect(
      screen.getByText(/Add a scheme \(e\.g\. https:\/\/\) for another site, or start with \/ for a Perses page/),
    ).toBeInTheDocument();

    for (const url of ['/explore?trace=${traceId}', '${tracingUrl}/trace/${traceId}']) {
      rerender(<ExemplarLinksEditor value={[{ url, traceIDLabel: 'trace_id' }]} onChange={onChange} />);
      expect(
        screen.queryByText(/Add a scheme \(e\.g\. https:\/\/\) for another site, or start with \/ for a Perses page/),
      ).not.toBeInTheDocument();
    }
  });

  it('warns when the URL has no trace ID placeholder', () => {
    const { rerender } = render(
      <ExemplarLinksEditor
        value={[{ url: 'https://jaeger.example.com/trace/${traceID}', traceIDLabel: 'traceID' }]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeValid();
    expect(screen.getByText(/has no \$\{traceId\} placeholder/)).toBeInTheDocument();

    rerender(<ExemplarLinksEditor value={[jaeger]} onChange={onChange} />);
    expect(screen.queryByText(/has no \$\{traceId\} placeholder/)).not.toBeInTheDocument();
  });

  it('cannot be edited when read-only', () => {
    render(<ExemplarLinksEditor value={[jaeger]} onChange={onChange} isReadonly />);
    expect(screen.getByRole('textbox', { name: 'URL' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove link 1' })).not.toBeInTheDocument();
  });
});
