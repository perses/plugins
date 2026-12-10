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
import { interpolate, InterpolationFormat, parseFormat, replaceVariables } from '@perses-dev/components';
import type { ExemplarLink, Labels } from '@perses-dev/spec';

import type { PrometheusExemplarLinkSpec } from '../types';

/**
 * Name of the placeholder replaced with the trace ID of the exemplar in a link URL.
 * Same name as the one supported by the links of the TraceTable panel.
 */
export const TRACE_ID_VARIABLE = 'traceId';

// Matches ${traceId}, ${traceId:format} and $traceId.
const TRACE_ID_PATTERN = /\$\{traceId(?::([a-zA-Z]+))?\}|\$traceId\b/;
const TRACE_ID_REGEX = new RegExp(TRACE_ID_PATTERN, 'g');

/**
 * Returns true when the URL of a link has a trace ID placeholder, i.e. when the trace ID of the
 * exemplar will be inserted in it.
 */
export function hasTraceIdPlaceholder(url: string): boolean {
  return TRACE_ID_PATTERN.test(url);
}

// Matches a single variable reference: $name, ${name}, ${name.field} and ${name:format}.
// Same syntax as the variable interpolation of @perses-dev/components.
// TODO: remove this regex and replaceEachVariable, and call replaceVariables on the whole text, once
// the interpolator of @perses-dev/components resolves each reference with its own format (and does
// not replace a variable name that is only the start of a longer one, like $env in $environment).
const VARIABLE_REFERENCE_REGEX = /\$(\w+)|\$\{(\w+)(?:\.([^:^}]+))?(?::([^}]+))?\}/g;

/**
 * Replaces every variable reference of a URL template, the trace ID placeholder included, with the
 * given sample value. Used to check the shape of a template whose variables are only known at
 * runtime, e.g. a port or the end of a host given by a variable.
 */
export function fillUrlTemplate(url: string, sample: string): string {
  return url.replace(VARIABLE_REFERENCE_REGEX, sample);
}

/**
 * Returns true when the URL template uses dashboard variables, i.e. variables other than the trace ID.
 */
export function hasDashboardVariables(url: string): boolean {
  return [...url.matchAll(VARIABLE_REFERENCE_REGEX)].some(
    ([, shortName, bracedName]) => (shortName ?? bracedName) !== TRACE_ID_VARIABLE,
  );
}

/**
 * A link of the datasource whose URL only has the trace ID left to resolve.
 */
export interface ExemplarLinkTemplate {
  name?: string;
  url: string;
  traceIDLabel: string;
}

/**
 * Resolves the dashboard variables of the links configured on the datasource. This is the same
 * for every exemplar of a query, so it is done once instead of once per exemplar.
 */
export function prepareExemplarLinks(
  links: PrometheusExemplarLinkSpec[] | undefined,
  variableState: VariableStateMap,
): ExemplarLinkTemplate[] {
  if (!Array.isArray(links) || links.length === 0) return [];

  // The trace ID placeholder always refers to the exemplar, even when the dashboard
  // has a variable with the same name.
  const { [TRACE_ID_VARIABLE]: _shadowed, ...variables } = variableState;

  return (
    links
      // A spec that bypassed the validation can have links without a URL or a trace ID label: they are
      // skipped rather than failing the query, as exemplars must never impact the panel itself.
      .filter(
        (link) =>
          typeof link?.url === 'string' &&
          link.url !== '' &&
          typeof link.traceIDLabel === 'string' &&
          link.traceIDLabel !== '',
      )
      .map((link) => ({
        name: typeof link.name === 'string' && link.name ? replaceEachVariable(link.name, variables) : undefined,
        url: replaceEachVariable(link.url, variables),
        traceIDLabel: link.traceIDLabel,
      }))
  );
}

/**
 * Replaces the dashboard variables of a text one reference at a time. Interpolating the whole text
 * at once keeps a single format per variable name (`${env}` and `${env:percentencode}` cannot both
 * be resolved) and replaces names as substrings (a variable `trace` would replace the start of
 * `$traceId`). A reference whose variable is unknown, such as the trace ID placeholder, is kept.
 */
function replaceEachVariable(text: string, variables: VariableStateMap): string {
  return text.replace(VARIABLE_REFERENCE_REGEX, (reference) => replaceVariables(reference, variables));
}

/**
 * Builds the links of an exemplar from the links configured on the datasource.
 * A link is only produced when the exemplar has the label holding the trace ID.
 * Returns undefined when there is no link, so the exemplar payload is left unchanged.
 */
export function buildExemplarLinks(templates: ExemplarLinkTemplate[], labels: Labels): ExemplarLink[] | undefined {
  // A Prometheus-compatible backend could send an exemplar without labels: it gets no link rather
  // than failing the query, as exemplars must never impact the panel itself.
  if (templates.length === 0 || typeof labels !== 'object' || labels === null) return undefined;

  const links: ExemplarLink[] = [];
  for (const template of templates) {
    // Labels is a plain object: a label named like an Object.prototype member (e.g. constructor)
    // must not be read from the prototype when the exemplar does not have it.
    const traceId = Object.hasOwn(labels, template.traceIDLabel) ? labels[template.traceIDLabel] : undefined;
    if (typeof traceId !== 'string' || traceId === '') continue;

    const url = template.url.replace(TRACE_ID_REGEX, (_match, format: string | undefined) =>
      // The trace ID comes from the scraped data: it is URL encoded by default so it cannot alter
      // the structure of the URL, like the cell values embedded in the links of the Table panel.
      interpolate([traceId], TRACE_ID_VARIABLE, parseFormat(format) ?? InterpolationFormat.PERCENTENCODE),
    );
    links.push(template.name ? { name: template.name, url } : { url });
  }
  return links.length > 0 ? links : undefined;
}
