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

import type { ClickHouseQuerySpec } from '../../model/execute-query';
import type { ClickHouseQueryBuilderSpec } from '../../query-builder/query-builder-types';

export interface ClickHouseProfileQuerySpec extends ClickHouseQuerySpec {
  /** State of the query builder, when it wrote the query. The query is the statement that runs. */
  builder?: ClickHouseQueryBuilderSpec;
}
