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

import type { QueryDefinition } from '@perses-dev/spec';

import { buildQuery, withQuery } from '../query-builder/build-query';
import { parseQuery } from '../query-builder/parse-query';
import type {
  ClickHouseQueryBuilderSpec,
  QueryBuilderFilter,
  QueryBuilderKind,
} from '../query-builder/query-builder-types';

/** The fields of a query spec the builder reads and writes. */
export interface BuilderQuerySpec {
  query: string;
  builder?: ClickHouseQueryBuilderSpec;
}

/** builderOf returns the state of the builder of a query: the saved one, or else the one its SQL reads into. */
export function builderOf(
  kind: QueryBuilderKind,
  spec: Partial<BuilderQuerySpec>,
): ClickHouseQueryBuilderSpec | undefined {
  if (spec.builder !== undefined) return spec.builder;
  const parsed = spec.query ? parseQuery(kind, spec.query) : undefined;
  return parsed && 'builder' in parsed ? parsed.builder : undefined;
}

/**
 * withFilter returns a query keeping only the rows that meet a filter, written by the builder, or undefined when the
 * builder can not write the query.
 */
export function withFilter<Spec extends BuilderQuerySpec>(
  kind: QueryBuilderKind,
  spec: Spec,
  filter: QueryBuilderFilter,
): Spec | undefined {
  const builder = builderOf(kind, spec);
  if (builder === undefined) return undefined;
  const next: ClickHouseQueryBuilderSpec = { ...builder, filters: [...(builder.filters ?? []), filter] };
  return withQuery(spec, buildQuery(kind, next), next);
}

/** withSpec returns a query definition with another plugin spec. */
export function withSpec(query: QueryDefinition, spec: object): QueryDefinition {
  return { ...query, spec: { ...query.spec, plugin: { ...query.spec.plugin, spec: { ...spec } } } };
}
