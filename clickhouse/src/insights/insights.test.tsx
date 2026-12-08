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

import type { LogEntry } from '@perses-dev/spec';
import { fireEvent, render, screen } from '@testing-library/react';

import { rankDifferences } from './compare';
import { DifferenceList } from './DifferenceList';
import { summarizeFields } from './log-fields';
import { findPatterns, patternRegex } from './log-patterns';
import { LogInsights } from './LogInsights';

function log(line: string, labels: Record<string, string> = {}): LogEntry {
  return { timestamp: 0, line, labels };
}

const LINES = [
  'GET /api/cart 200 in 12ms',
  'GET /api/cart 200 in 7ms',
  'GET /api/cart 500 in 1023ms',
  'payment 4bf92f3577b34da6a3ce929d0e0e4736 failed: card declined',
  'payment 00f067aa0ba902b7a3ce929d0e0e4736 failed: card declined',
  'user 550e8400-e29b-41d4-a716-446655440000 logged in from 10.0.0.12',
  'GET /api/product 200 in 3ms',
];

describe('summarizeFields', () => {
  it('counts the values of the labels, the fields worth filtering on first', () => {
    const fields = summarizeFields([
      log('a', { level: 'info', service: 'cart', id: '1', host: 'h' }),
      log('b', { level: 'info', service: 'checkout', id: '2', host: 'h' }),
      log('c', { level: 'error', service: 'cart', id: '3', host: 'h', rare: 'x' }),
      log('d', { level: 'info', id: '4', host: 'h' }),
    ]);
    // The fields of every log first, then the ones with a single value.
    expect(fields.map((field) => field.name)).toEqual(['level', 'id', 'service', 'host', 'rare']);
    expect(fields[0]).toEqual({
      name: 'level',
      count: 4,
      distinct: 2,
      values: [
        { value: 'info', count: 3 },
        { value: 'error', count: 1 },
      ],
      allValues: [
        { value: 'info', count: 3 },
        { value: 'error', count: 1 },
      ],
    });
    // Every value is kept, beyond the most frequent ones.
    expect(
      summarizeFields(Array.from({ length: 8 }, (_value, index) => log('x', { id: String(index) })))[0]?.allValues,
    ).toHaveLength(8);
    expect(fields.find((field) => field.name === 'service')?.count).toBe(3);
  });
});

describe('findPatterns', () => {
  it('groups the lines saying the same thing, whatever their numbers and IDs', () => {
    expect(findPatterns(LINES).map(({ pattern, count }) => [pattern, count])).toEqual([
      ['GET <*> <*> in <*>', 4],
      ['payment <*> failed: card declined', 2],
      ['user <*> logged in from <*>', 1],
    ]);
  });

  it('groups the lines whatever their dates and times', () => {
    expect(
      findPatterns([
        '[2026-12-08T20:38:19.097Z] "GET /api/cart HTTP/1.1" 200',
        '[2026-12-08T21:02:41.512Z] "GET /api/cart HTTP/1.1" 200',
        '2026-12-08 21:02:41,512 WARN cache miss',
        '21:02:41 WARN cache miss',
      ]).map(({ pattern }) => pattern),
    ).toEqual(['[<*>] "GET /api/cart HTTP/<*>" <*>', '<*> WARN cache miss']);
  });

  it('writes a regular expression matching the lines of a pattern, and only them', () => {
    const [requests, payments] = findPatterns(LINES);
    const regex = new RegExp(patternRegex(requests?.pattern ?? ''));
    expect(LINES.filter((line) => regex.test(line))).toHaveLength(4);
    expect(new RegExp(patternRegex(payments?.pattern ?? '')).test(LINES[3] ?? '')).toBe(true);
    // The other characters of a regular expression are escaped.
    expect(patternRegex('a.b (c) <*>')).toBe(String.raw`^\s*a\.b\s+\(c\)\s+.*?\s*$`);
    // A dollar is not read as a variable.
    expect(patternRegex('cd $HOME')).toBe(String.raw`^\s*cd\s+[$]HOME\s*$`);
    expect(new RegExp(patternRegex('cd $HOME')).test('cd $HOME')).toBe(true);
  });
});

describe('rankDifferences', () => {
  it('ranks the values more frequent in the selection, leaving the identifiers out', () => {
    const counts = [
      { attribute: 'service', value: 'checkout', selected: 8, baseline: 10 },
      { attribute: 'service', value: 'cart', selected: 2, baseline: 90 },
      { attribute: 'region', value: 'eu', selected: 5, baseline: 10 },
      ...Array.from({ length: 60 }, (_value, id) => ({ attribute: 'id', value: String(id), selected: 1, baseline: 0 })),
    ];
    const ranked = rankDifferences(counts, { selected: 10, baseline: 100 });
    expect(ranked.map(({ attribute, value, difference }) => [attribute, value, Number(difference.toFixed(2))])).toEqual(
      [
        ['service', 'checkout', 0.7],
        ['region', 'eu', 0.4],
      ],
    );
  });
});

describe('LogInsights', () => {
  it('filters on a value of a field, splits the volume by a field and filters on a pattern', () => {
    const onFieldFilter = vi.fn();
    const onPatternFilter = vi.fn();
    const onGroupBy = vi.fn();
    const entries = LINES.map((line, index) => log(line, { service: index < 3 ? 'cart' : 'checkout' }));
    render(
      <LogInsights
        entries={entries}
        height={500}
        onFieldFilter={onFieldFilter}
        onPatternFilter={onPatternFilter}
        onGroupBy={onGroupBy}
      />,
    );

    expect(screen.getByText('Among the 7 logs of the query.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Filter out service = checkout' }));
    expect(onFieldFilter).toHaveBeenCalledWith('service', 'checkout', false);
    fireEvent.click(screen.getByRole('button', { name: 'Split the volume by service' }));
    expect(onGroupBy).toHaveBeenCalledWith('service');

    fireEvent.click(screen.getByRole('tab', { name: 'Patterns' }));
    fireEvent.click(screen.getByRole('button', { name: 'Filter for the pattern GET <*> <*> in <*>' }));
    expect(onPatternFilter).toHaveBeenCalledWith(
      expect.objectContaining({ pattern: 'GET <*> <*> in <*>', count: 4 }),
      true,
    );
  });

  it('filters on a value of a field it does not list, suggesting the values of the logs', () => {
    const onFieldFilter = vi.fn();
    const entries = ['cart', 'cart', 'checkout', 'ad', 'email', 'quote', 'shipping'].map((service) =>
      log('x', { service }),
    );
    render(<LogInsights entries={entries} height={500} onFieldFilter={onFieldFilter} />);

    fireEvent.click(screen.getByRole('button', { name: 'Filter on another value of service' }));
    const input = screen.getByRole('combobox', { name: 'Value of service to filter on' });
    expect(input).toHaveFocus();

    // Every value of the logs is suggested, with its number of logs.
    fireEvent.change(input, { target: { value: 'sh' } });
    fireEvent.click(screen.getByRole('option', { name: /shipping/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Filter out the typed value of service' }));
    expect(onFieldFilter).toHaveBeenLastCalledWith('service', 'shipping', false);

    // A value the logs do not have can be typed too: Enter keeps its logs.
    fireEvent.change(input, { target: { value: 'payment' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onFieldFilter).toHaveBeenLastCalledWith('service', 'payment', true);
  });

  it('only offers the filters the explorer implements', () => {
    render(<LogInsights entries={[log('a', { level: 'info' }), log('b', { level: 'error' })]} height={500} />);
    expect(screen.getByText('info')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Filter for/ })).toBeNull();
  });
});

describe('DifferenceList', () => {
  it('lists the values telling the selection apart, and filters on them', () => {
    const onFilter = vi.fn();
    render(
      <DifferenceList
        differences={rankDifferences([{ attribute: 'service', value: 'checkout', selected: 8, baseline: 10 }], {
          selected: 10,
          baseline: 100,
        })}
        selectedLabel="Slowest 10%"
        baselineLabel="Other spans"
        onFilter={onFilter}
      />,
    );
    expect(screen.getByText('80%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Filter for service = checkout' }));
    expect(onFilter).toHaveBeenCalledWith('service', 'checkout');
  });
});

describe('summarizeFields with identifiers', () => {
  it('lists the identifiers after the fields with several values', () => {
    const entries = Array.from({ length: 30 }, (_value, index) =>
      log('x', { id: String(index), level: index % 2 === 0 ? 'info' : 'error' }),
    );
    expect(summarizeFields(entries).map((field) => field.name)).toEqual(['level', 'id']);
  });
});
