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

import type ASTNode from './ast';
import { aggregationType, binaryOperatorType, matchType, nodeType, vectorMatchCardinality } from './ast';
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

const binaryExpr = (on: boolean, labels: string[], card: vectorMatchCardinality, include: string[]): ASTNode => ({
  type: nodeType.binaryExpr,
  op: binaryOperatorType.mul,
  lhs: selector('foo'),
  rhs: selector('bar'),
  matching: { card, labels, on, include },
  bool: false,
});

describe('serializeNode', () => {
  it('should keep group_left after an empty ignoring()', () => {
    expect(serializeNode(binaryExpr(false, [], vectorMatchCardinality.manyToOne, ['job']))).toEqual(
      'foo * ignoring() group_left(job) bar',
    );
  });

  it('should keep group_right after an empty ignoring()', () => {
    expect(serializeNode(binaryExpr(false, [], vectorMatchCardinality.oneToMany, []))).toEqual(
      'foo * ignoring() group_right() bar',
    );
  });

  it('should not add a matching clause for one-to-one matching without labels', () => {
    expect(serializeNode(binaryExpr(false, [], vectorMatchCardinality.oneToOne, []))).toEqual('foo * bar');
  });

  it('should serialize on() with labels', () => {
    expect(serializeNode(binaryExpr(true, ['instance'], vectorMatchCardinality.manyToOne, ['job']))).toEqual(
      'foo * on(instance) group_left(job) bar',
    );
  });

  // https://github.com/perses/plugins/issues/1024: output must stay valid PromQL.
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
    expect(serializeNode(node)).toEqual(
      'sum by("app.kubernetes.io/name", handler) (prometheus_http_requests_total{"app.kubernetes.io/name"="checkout"})',
    );
    expect(isValidPromQL(serializeNode(node))).toBe(true);
  });

  it('should quote label names in on(), ignoring() and group_left()', () => {
    expect(serializeNode(binaryExpr(true, ['k8s-pod'], vectorMatchCardinality.manyToOne, ['team/name']))).toEqual(
      'foo * on("k8s-pod") group_left("team/name") bar',
    );
    expect(serializeNode(binaryExpr(false, ['k8s-pod'], vectorMatchCardinality.oneToOne, []))).toEqual(
      'foo * ignoring("k8s-pod") bar',
    );
    expect(
      isValidPromQL(serializeNode(binaryExpr(true, ['k8s-pod'], vectorMatchCardinality.manyToOne, ['team/name']))),
    ).toBe(true);
  });

  it('should put a metric name that needs quoting first inside the braces', () => {
    expect(serializeNode(selector('my.metric', [{ name: 'job', type: matchType.equal, value: 'x' }]))).toEqual(
      '{"my.metric",job="x"}',
    );
    expect(serializeNode(selector('my.metric'))).toEqual('{"my.metric"}');
    expect(
      isValidPromQL(serializeNode(selector('my.metric', [{ name: 'job', type: matchType.equal, value: 'x' }]))),
    ).toBe(true);
  });

  it('should escape line breaks in label values and string literals', () => {
    expect(
      serializeNode(
        selector('up', [
          { name: 'job', type: matchType.equal, value: 'prometheus' },
          { name: 'note', type: matchType.notEqual, value: 'line1\nline2\r' },
        ]),
      ),
    ).toEqual('up{job="prometheus",note!="line1\\nline2\\r"}');
    expect(isValidPromQL('up{job="prometheus",note!="line1\\nline2\\r"}')).toBe(true);
    expect(serializeNode({ type: nodeType.stringLiteral, val: 'a\nb' })).toEqual('"a\\nb"');
  });
});
