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

import { attributeExpression, compareQuery, compareSource, readComparison } from './compare-query';

describe('compareQuery', () => {
  it('compares the spans of a search, with its table and filters', () => {
    const source = compareSource(
      {
        table: 'otel.otel_traces',
        timeColumn: 'Timestamp',
        filters: [{ column: 'ServiceName', operator: '=', value: 'cart' }],
      },
      'otel_traces',
    );
    expect(source).toEqual({
      table: 'otel.otel_traces',
      conditions: ['$__timeFilter(Timestamp)', "ServiceName = 'cart'"],
    });

    const slowest = compareQuery('slowest', source);
    expect(slowest).toContain(
      "Duration > (SELECT quantile(0.9)(Duration) FROM otel.otel_traces WHERE $__timeFilter(Timestamp) AND ServiceName = 'cart') AS is_selected",
    );
    expect(slowest).toContain("[('__total__', '')]");
    expect(slowest).toContain(
      "arrayMap((k, v) -> (concat('SpanAttributes.', k), v), mapKeys(SpanAttributes), mapValues(SpanAttributes))",
    );
    expect(slowest).toContain('LIMIT 100000');
    expect(compareQuery('errors', source)).toContain("StatusCode = 'Error' AS is_selected");
  });

  it('compares every span of the traces table when the search can not be read', () => {
    expect(compareSource(undefined, 'app.spans')).toEqual({
      table: 'app.spans',
      conditions: ['$__timeFilter(Timestamp)'],
    });
  });

  it('reads the counts and the totals of a comparison', () => {
    const rows = [
      ['__total__', '', '10', '90'],
      ['ServiceName', 'cart', '8', '10'],
      ['StatusCode', 'Error', '10', '0'],
    ];
    expect(readComparison({ rows }, 'slowest').counts).toHaveLength(2);
    // The status of the spans in error tells nothing about them.
    expect(readComparison({ rows }, 'errors')).toEqual({
      counts: [{ attribute: 'ServiceName', value: 'cart', selected: 8, baseline: 10 }],
      totals: { selected: 10, baseline: 90 },
    });
  });

  it('filters on an attribute of the comparison', () => {
    expect(attributeExpression('ServiceName')).toBe('ServiceName');
    expect(attributeExpression('SpanAttributes.http.route')).toBe("SpanAttributes['http.route']");
    expect(attributeExpression('ResourceAttributes.k8s.pod.name')).toBe("ResourceAttributes['k8s.pod.name']");
  });
});
