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

import { LanguageType, promQLLanguage } from '@prometheus-io/codemirror-promql';
import { render } from '@testing-library/react';

import type ASTNode from './ast';
import { aggregationType, binaryOperatorType, matchType, nodeType, vectorMatchCardinality } from './ast';
import { formatNode } from './format';
import serializeNode from './serialize';

const promql = promQLLanguage(LanguageType.PromQL).parser;

// What Prometheus would reject: the parser marks it with an error node.
const isValidPromQL = (query: string): boolean => {
  let valid = true;
  promql.parse(query).iterate({
    enter: (n) => {
      if (n.type.isError) valid = false;
    },
  });
  return valid;
};

const selector = (name: string, matchers: Array<{ name: string; type: matchType; value: string }> = []): ASTNode => ({
  type: nodeType.vectorSelector,
  name,
  matchers,
  offset: 0,
  timestamp: null,
  startOrEnd: null,
});

// The text the tree view shows, and the user copies.
const formatted = (node: ASTNode): string => render(formatNode(node, true)).container.textContent ?? '';

// https://github.com/perses/plugins/issues/1024: the shown query must stay valid PromQL.
describe('formatNode', () => {
  it('should quote label names outside the classic charset in matchers and grouping', () => {
    const node: ASTNode = {
      type: nodeType.aggregation,
      op: aggregationType.sum,
      param: null,
      without: false,
      grouping: ['app.kubernetes.io/name', 'handler'],
      expr: selector('prometheus_http_requests_total', [
        {
          name: 'app.kubernetes.io/name',
          type: matchType.equal,
          value: 'checkout',
        },
      ]),
    };
    expect(formatted(node)).toContain('by("app.kubernetes.io/name", handler)');
    expect(formatted(node)).toContain('prometheus_http_requests_total{"app.kubernetes.io/name"="checkout"}');
    expect(isValidPromQL(formatted(node))).toBe(true);
  });

  it('should quote label names in on() and group_left()', () => {
    const node: ASTNode = {
      type: nodeType.binaryExpr,
      op: binaryOperatorType.mul,
      lhs: selector('foo'),
      rhs: selector('bar'),
      matching: {
        card: vectorMatchCardinality.manyToOne,
        labels: ['k8s-pod'],
        on: true,
        include: ['team/name'],
      },
      bool: false,
    };
    expect(formatted(node)).toContain('on("k8s-pod")');
    expect(formatted(node)).toContain('group_left("team/name")');
    expect(isValidPromQL(formatted(node))).toBe(true);
  });

  it('should put a metric name that needs quoting first inside the braces', () => {
    const node = selector('my.metric', [{ name: 'job', type: matchType.equal, value: 'x' }]);
    expect(formatted(node)).toEqual('{"my.metric",job="x"}');
    expect(formatted(node)).toEqual(serializeNode(node));
    expect(isValidPromQL(formatted(node))).toBe(true);
  });

  it('should escape line breaks in label values', () => {
    const node = selector('up', [{ name: 'note', type: matchType.notEqual, value: 'line1\nline2' }]);
    expect(formatted(node)).toEqual('up{note!="line1\\nline2"}');
    expect(isValidPromQL(formatted(node))).toBe(true);
  });
});
