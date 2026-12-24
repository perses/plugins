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

import type { BarChartData } from './BarChartBase';
import {
  barLinkHref,
  calculatePercentages,
  fieldLinkParams,
  getOverrideColor,
  isDataLink,
  sortSeriesData,
  withLiveDashboardVars,
  withLocationTime,
} from './utils';

const MOCK_DATA: BarChartData[] = [
  {
    label: 'Label 1',
    value: 3,
  },
  {
    label: 'Label 2',
    value: 2,
  },
  {
    label: 'Label 3',
    value: 0,
  },
  {
    label: 'Label 4',
    value: 5,
  },
  {
    label: 'Label 5',
    value: null,
  },
];

describe('isDataLink', () => {
  it('accepts a data link that has a URL', () => {
    expect(isDataLink({ url: '/d?var-instance=${__field.labels.instance}', placement: 'data' })).toBe(true);
  });

  it('rejects a header link, a missing placement, an empty URL, and a tag link', () => {
    expect(isDataLink({ url: '/d?var-instance=${__field.labels.instance}', placement: 'header' })).toBe(false);
    expect(isDataLink({ url: '/d?var-instance=${__field.labels.instance}' })).toBe(false);
    expect(isDataLink({ url: '', placement: 'data' })).toBe(false);
    expect(isDataLink({ name: 'Traffic', tags: ['traffic'], placement: 'data' })).toBe(false);
  });
});

describe('barLinkHref', () => {
  const template =
    '/projects/perses/dashboards/nodes?var-instance=${__field.labels.instance}&var-job=$job&var-namespace=$namespace';

  it('fills the series label and the dashboard variables', () => {
    const href = barLinkHref(template, { instance: 'node-a' }, { job: { value: 'demo', loading: false } });
    expect(href).toContain('var-instance=node-a');
    expect(href).toContain('var-job=demo');
    expect(href).toContain('var-namespace=$namespace');
    expect(href).not.toContain('__field');
  });

  it('keeps All as $__all', () => {
    const href = barLinkHref(
      '/projects/perses/dashboards/nodes?var-namespace=$namespace&var-job=${job:csv}',
      {},
      {
        namespace: { value: '$__all', loading: false, customAllValue: '.*' },
        job: { value: ['demo'], loading: false },
      },
    );
    expect(href).toContain('var-namespace=$__all');
    expect(href).toContain('var-job=demo');
    expect(href).not.toContain('.*');
  });

  it('keeps a custom All value as $__all on a renamed parameter', () => {
    const href = barLinkHref(
      '/d?var-target=$source',
      {},
      { source: { value: '.+', loading: false, customAllValue: '.+' } },
    );
    expect(href).toContain('var-target=$__all');
    expect(href).not.toContain('.+');
  });

  it('fills a field label beside an already encoded variable', () => {
    const href = barLinkHref(
      '/d?var-instance=${__field.labels.instance}&var-job=%24job',
      { instance: 'node-a' },
      { job: { value: 'demo', loading: false } },
    );
    expect(href).toContain('var-instance=node-a');
    expect(href).toContain('var-job=demo');
    expect(href).not.toContain('__field');
  });

  it('names the field-label query params', () => {
    expect(fieldLinkParams(template)).toEqual(['var-instance']);
    expect(fieldLinkParams('/d?var-instance=node-${__field.labels.instance}')).toEqual(['var-instance']);
  });

  it('prefers the address bar and keeps the series label', () => {
    const href = withLiveDashboardVars(
      '/projects/perses/dashboards/nodes?var-instance=node-a&var-namespace=.*&var-job=(demo)&var-pod=.*',
      '?var-instance=other&var-namespace=$__all&var-job=demo&start=1h',
      fieldLinkParams(template),
      `${template}&var-pod=$pod`,
    );
    expect(href).toContain('var-instance=node-a');
    expect(href).toContain('var-namespace=$__all');
    expect(href).toContain('var-job=demo');
    expect(href).toContain('var-pod=$__all');
    expect(href).not.toContain('.*');
    expect(href).not.toContain('other');
  });

  it('keeps a literal and a variable of another name', () => {
    const href = withLiveDashboardVars(
      '/d?var-job=backend&var-stack=api',
      '?var-job=frontend&var-stack=frontend',
      [],
      '/d?var-job=backend&var-stack=$other',
    );
    expect(href).toContain('var-job=backend');
    expect(href).toContain('var-stack=api');
  });

  it('restores a renamed variable from the address bar', () => {
    const href = withLiveDashboardVars('/d?var-target=.+', '?var-source=$__all', [], '/d?var-target=$source');
    expect(href).toContain('var-target=$__all');
    expect(href).not.toContain('.+');
  });

  it('leaves a literal .* and a cross-variable .* in place', () => {
    expect(withLiveDashboardVars('/d?var-job=.*', '', [], '/d?var-job=.*')).toContain('var-job=.*');
    expect(withLiveDashboardVars('/d?var-target=.*', '', [], '/d?var-target=$source')).toContain('var-target=.*');
  });

  it('restores All when the same variable interpolated to .*', () => {
    expect(withLiveDashboardVars('/d?var-job=.*', '', [], '/d?var-job=$job')).toContain('var-job=$__all');
  });

  it('keeps a field placeholder written inside the parameter value', () => {
    const source = '/d?var-instance=node-${__field.labels.instance}';
    const href = withLiveDashboardVars(
      '/d?var-instance=node-a',
      '?var-instance=other',
      fieldLinkParams(source),
      source,
    );
    expect(href).toContain('var-instance=node-a');
  });

  it('keeps the current time range', () => {
    expect(withLocationTime('/projects/perses/dashboards/nodes?var-instance=node-a', '?start=1h&tz=UTC')).toBe(
      '/projects/perses/dashboards/nodes?var-instance=node-a&start=1h&tz=UTC',
    );
  });

  it('keeps a query-only, path-relative, or protocol-relative prefix', () => {
    expect(withLocationTime('?var-instance=node-a#details', '?start=1h')).toBe('?var-instance=node-a&start=1h#details');
    expect(withLocationTime('nodes?var-instance=node-a', '?start=1h')).toBe('nodes?var-instance=node-a&start=1h');
    expect(withLocationTime('//monitor.example/explore?var-instance=node-a', '?start=1h')).toBe(
      '//monitor.example/explore?var-instance=node-a&start=1h',
    );
  });

  it('keeps an absolute origin and a fragment', () => {
    expect(withLocationTime('https://monitor.example/explore?var-instance=node-a#details', '?start=1h')).toBe(
      'https://monitor.example/explore?var-instance=node-a&start=1h#details',
    );
    expect(
      withLiveDashboardVars(
        'https://monitor.example/explore?var-job=demo#details',
        '?var-job=frontend',
        [],
        'https://monitor.example/explore?var-job=$job#details',
      ),
    ).toBe('https://monitor.example/explore?var-job=frontend#details');
  });
});

describe('calculatePercentages', () => {
  it('calculates correct percentage values', () => {
    const percentages = calculatePercentages(MOCK_DATA);
    expect(percentages).toEqual([
      {
        label: 'Label 1',
        value: 30,
      },
      {
        label: 'Label 2',
        value: 20,
      },
      {
        label: 'Label 3',
        value: 0,
      },
      {
        label: 'Label 4',
        value: 50,
      },
      {
        label: 'Label 5',
        value: 0,
      },
    ]);
  });
});

describe('sortSeriesData', () => {
  it('sorts in ascending order', () => {
    const sorted = sortSeriesData(MOCK_DATA, 'asc');
    expect(sorted).toEqual([
      {
        label: 'Label 4',
        value: 5,
      },
      {
        label: 'Label 1',
        value: 3,
      },
      {
        label: 'Label 2',
        value: 2,
      },
      {
        label: 'Label 3',
        value: 0,
      },
      {
        label: 'Label 5',
        value: null,
      },
    ]);
  });

  it('sorts in descending order', () => {
    const sorted = sortSeriesData(MOCK_DATA, 'desc');
    expect(sorted).toEqual([
      {
        label: 'Label 5',
        value: null,
      },
      {
        label: 'Label 3',
        value: 0,
      },
      {
        label: 'Label 2',
        value: 2,
      },
      {
        label: 'Label 1',
        value: 3,
      },
      {
        label: 'Label 4',
        value: 5,
      },
    ]);
  });
});

describe('getOverrideColor', () => {
  it('returns the color of the first matching override', () => {
    const color = getOverrideColor('errors_total', [
      { regex: 'errors', color: '#ff0000' },
      { regex: 'total', color: '#00ff00' },
    ]);
    expect(color).toBe('#ff0000');
  });

  it('returns undefined when no override matches', () => {
    const color = getOverrideColor('latency', [{ regex: 'errors', color: '#ff0000' }]);
    expect(color).toBeUndefined();
  });

  it('returns undefined when overrides is undefined', () => {
    expect(getOverrideColor('errors')).toBeUndefined();
  });

  it('ignores invalid regex and continues to the next override', () => {
    const color = getOverrideColor('errors_total', [
      { regex: '[', color: '#ff0000' },
      { regex: 'errors', color: '#00ff00' },
    ]);
    expect(color).toBe('#00ff00');
  });

  it('ignores empty regex and continues to the next override', () => {
    const color = getOverrideColor('errors_total', [
      { regex: '', color: '#ff0000' },
      { regex: 'errors', color: '#00ff00' },
    ]);
    expect(color).toBe('#00ff00');
  });

  it('ignores empty regex and falls back to undefined if no other overrides match', () => {
    const color = getOverrideColor('latency', [
      { regex: '', color: '#ff0000' },
      { regex: 'errors', color: '#00ff00' },
    ]);
    expect(color).toBeUndefined();
  });
});
