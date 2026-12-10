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

import type { VariableStateMap } from '@perses-dev/components';

import type { PrometheusExemplarLinkSpec } from '../types';
import {
  buildExemplarLinks,
  fillUrlTemplate,
  hasDashboardVariables,
  hasTraceIdPlaceholder,
  prepareExemplarLinks,
} from './exemplar-links';

function build(
  links: PrometheusExemplarLinkSpec[] | undefined,
  labels: Record<string, string>,
  variableState: VariableStateMap = {},
): ReturnType<typeof buildExemplarLinks> {
  return buildExemplarLinks(prepareExemplarLinks(links, variableState), labels);
}

describe('exemplar links', () => {
  const jaeger: PrometheusExemplarLinkSpec = {
    name: 'Jaeger',
    url: 'http://localhost:16686/trace/${traceId}',
    traceIDLabel: 'trace_id',
  };

  it('returns undefined when the datasource has no links', () => {
    expect(build(undefined, { trace_id: 'abc123' })).toBeUndefined();
    expect(build([], { trace_id: 'abc123' })).toBeUndefined();
  });

  it('replaces the trace ID placeholder with the value of the trace ID label', () => {
    expect(build([jaeger], { trace_id: 'abc123', span_id: 'def456' })).toEqual([
      { name: 'Jaeger', url: 'http://localhost:16686/trace/abc123' },
    ]);
  });

  it('supports the short placeholder syntax and several occurrences', () => {
    const link = { url: 'https://traces.example.com/$traceId?id=${traceId}', traceIDLabel: 'traceID' };
    expect(build([link], { traceID: 'abc123' })).toEqual([{ url: 'https://traces.example.com/abc123?id=abc123' }]);
  });

  it('skips the links whose trace ID label is missing or empty on the exemplar', () => {
    const tempo = { name: 'Tempo', url: 'https://tempo.example.com/trace/${traceId}', traceIDLabel: 'traceID' };
    expect(build([jaeger, tempo], { traceID: 'abc123' })).toEqual([
      { name: 'Tempo', url: 'https://tempo.example.com/trace/abc123' },
    ]);
    expect(build([jaeger, tempo], { user: 'alice' })).toBeUndefined();
    expect(build([jaeger], { trace_id: '' })).toBeUndefined();
  });

  it('does not read a missing trace ID label from the object prototype', () => {
    for (const traceIDLabel of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      const link = { url: 'https://traces.example.com/${traceId}', traceIDLabel };
      expect(build([link], { trace_id: 'abc123' })).toBeUndefined();
    }
    const link = { url: 'https://traces.example.com/${traceId}', traceIDLabel: 'constructor' };
    expect(build([link], { constructor: 'abc123' })).toEqual([{ url: 'https://traces.example.com/abc123' }]);
  });

  it('skips malformed links instead of throwing', () => {
    // e.g. a spec that bypassed the validation of the datasource
    const malformed = [
      { traceIDLabel: 'trace_id' },
      { url: 'https://traces.example.com/${traceId}' },
      { url: 42, traceIDLabel: 'trace_id' },
    ] as unknown as PrometheusExemplarLinkSpec[];
    expect(() => build([...malformed, jaeger], { trace_id: 'abc123' })).not.toThrow();
    expect(build([...malformed, jaeger], { trace_id: 'abc123' })).toEqual([
      { name: 'Jaeger', url: 'http://localhost:16686/trace/abc123' },
    ]);
  });

  it('ignores a null link or links that are not a list', () => {
    expect(() =>
      build([null, jaeger] as unknown as PrometheusExemplarLinkSpec[], { trace_id: 'abc123' }),
    ).not.toThrow();
    expect(build([null, jaeger] as unknown as PrometheusExemplarLinkSpec[], { trace_id: 'abc123' })).toEqual([
      { name: 'Jaeger', url: 'http://localhost:16686/trace/abc123' },
    ]);
    expect(build('not a list' as unknown as PrometheusExemplarLinkSpec[], { trace_id: 'abc123' })).toBeUndefined();
    expect(build({} as unknown as PrometheusExemplarLinkSpec[], { trace_id: 'abc123' })).toBeUndefined();
  });

  it('URL encodes the trace ID by default', () => {
    expect(build([jaeger], { trace_id: '../admin?x=1&y=$z' })).toEqual([
      { name: 'Jaeger', url: 'http://localhost:16686/trace/..%2Fadmin%3Fx%3D1%26y%3D%24z' },
    ]);
  });

  it('honors an explicit format on the trace ID placeholder', () => {
    const link = { url: 'https://traces.example.com/${traceId:raw}', traceIDLabel: 'trace_id' };
    expect(build([link], { trace_id: 'a/b' })).toEqual([{ url: 'https://traces.example.com/a/b' }]);
  });

  it('replaces dashboard variables in the URL and the name', () => {
    const link = {
      name: 'Traces of $env',
      url: 'https://traces.example.com/${env}/trace/${traceId}',
      traceIDLabel: 'trace_id',
    };
    const variableState: VariableStateMap = { env: { value: 'prod', loading: false } };
    expect(build([link], { trace_id: 'abc123' }, variableState)).toEqual([
      { name: 'Traces of prod', url: 'https://traces.example.com/prod/trace/abc123' },
    ]);
  });

  it('gives the exemplar trace ID precedence over a dashboard variable with the same name', () => {
    const variableState: VariableStateMap = { traceId: { value: 'from-variable', loading: false } };
    expect(build([jaeger], { trace_id: 'abc123' }, variableState)).toEqual([
      { name: 'Jaeger', url: 'http://localhost:16686/trace/abc123' },
    ]);
  });

  it('keeps the short trace ID placeholder intact when a dashboard variable name is a prefix of it', () => {
    const link = { url: 'https://traces.example.com/trace/$traceId?source=$trace', traceIDLabel: 'trace_id' };
    const variableState: VariableStateMap = { trace: { value: 'prod', loading: false } };
    expect(build([link], { trace_id: 'abc123' }, variableState)).toEqual([
      { url: 'https://traces.example.com/trace/abc123?source=prod' },
    ]);
  });

  it('resolves each occurrence of a variable with its own format', () => {
    const link = {
      name: '${env} / ${env:singlequote}',
      url: 'https://traces.example.com/${env}/trace/${traceId}?q=${env:percentencode}',
      traceIDLabel: 'trace_id',
    };
    const variableState: VariableStateMap = { env: { value: 'a b', loading: false } };
    expect(build([link], { trace_id: 'abc123' }, variableState)).toEqual([
      { name: "a b / 'a b'", url: 'https://traces.example.com/a b/trace/abc123?q=a%20b' },
    ]);
  });

  it('does not replace a variable whose name is only the start of another one', () => {
    const link = { url: 'https://traces.example.com/$env/$environment/${traceId}', traceIDLabel: 'trace_id' };
    const variableState: VariableStateMap = { env: { value: 'prod', loading: false } };
    expect(build([link], { trace_id: 'abc123' }, variableState)).toEqual([
      { url: 'https://traces.example.com/prod/$environment/abc123' },
    ]);
  });

  it('uses the same default format as the dashboard for a multi-value variable', () => {
    const link = { url: 'https://traces.example.com/${traceId}?env=$env', traceIDLabel: 'trace_id' };
    const variableState: VariableStateMap = { env: { value: ['dev', 'prod'], loading: false } };
    expect(build([link], { trace_id: 'abc123' }, variableState)).toEqual([
      { url: 'https://traces.example.com/abc123?env=(dev|prod)' },
    ]);
  });

  it('replaces a variable that has no value yet with an empty value', () => {
    // e.g. a list variable still loading, without a default value
    const link = { url: 'https://traces.example.com/$env/${traceId}', traceIDLabel: 'trace_id' };
    const variableState: VariableStateMap = { env: { value: null, loading: true } };
    expect(build([link], { trace_id: 'abc123' }, variableState)).toEqual([
      { url: 'https://traces.example.com//abc123' },
    ]);
  });

  it('gives no link to an exemplar without labels', () => {
    // e.g. a Prometheus-compatible backend that omits the labels
    for (const labels of [null, undefined]) {
      expect(() => build([jaeger], labels as unknown as Record<string, string>)).not.toThrow();
      expect(build([jaeger], labels as unknown as Record<string, string>)).toBeUndefined();
    }
  });

  it('fills every variable reference of a URL template with a sample value', () => {
    expect(fillUrlTemplate('https://tempo:${port}/$env/${env:raw}/trace/${traceId}', '0')).toBe(
      'https://tempo:0/0/0/trace/0',
    );
  });

  it('tells whether a URL template uses dashboard variables', () => {
    expect(hasDashboardVariables('https://x/trace/${traceId}')).toBe(false);
    expect(hasDashboardVariables('https://x/trace/$traceId?f=${traceId:raw}')).toBe(false);
    expect(hasDashboardVariables('https://x.${domain}/trace/${traceId}')).toBe(true);
    expect(hasDashboardVariables('https://x/$env/trace/${traceId}')).toBe(true);
  });

  it('tells whether a URL has a trace ID placeholder', () => {
    expect(hasTraceIdPlaceholder('https://x/${traceId}')).toBe(true);
    expect(hasTraceIdPlaceholder('https://x/${traceId:raw}')).toBe(true);
    expect(hasTraceIdPlaceholder('https://x/$traceId')).toBe(true);
    expect(hasTraceIdPlaceholder('https://x/${traceID}')).toBe(false);
    expect(hasTraceIdPlaceholder('https://x/$traceIdentifier')).toBe(false);
  });

  it('does not interpolate variables contained in the trace ID itself', () => {
    const link = { url: 'https://traces.example.com/${traceId:raw}', traceIDLabel: 'trace_id' };
    const variableState: VariableStateMap = { env: { value: 'prod', loading: false } };
    expect(build([link], { trace_id: '$env' }, variableState)).toEqual([{ url: 'https://traces.example.com/$env' }]);
  });

  it('ignores incomplete links', () => {
    expect(build([{ url: '', traceIDLabel: 'trace_id' }], { trace_id: 'abc123' })).toBeUndefined();
    expect(
      build([{ url: 'https://traces.example.com/${traceId}', traceIDLabel: '' }], { '': 'abc123' }),
    ).toBeUndefined();
  });
});
