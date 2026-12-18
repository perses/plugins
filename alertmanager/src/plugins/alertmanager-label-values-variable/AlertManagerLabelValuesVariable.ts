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

import type { GetVariableOptionsContext, VariableOption, VariablePlugin } from '@perses-dev/plugin-system';
import {
  datasourceSelectValueToSelector,
  isVariableDatasource,
  parseVariables,
  replaceVariables,
} from '@perses-dev/plugin-system';

import type { AlertManagerClient } from '../../model';
import { ALERTMANAGER_DATASOURCE_KIND, DEFAULT_ALERTMANAGER } from '../../model';
import type { AlertManagerLabelValuesVariableOptions } from '../types';
import { AlertManagerLabelValuesVariableEditor } from './AlertManagerLabelValuesVariableEditor';

export const AlertManagerLabelValuesVariable: VariablePlugin<AlertManagerLabelValuesVariableOptions> = {
  getVariableOptions: async (
    spec: AlertManagerLabelValuesVariableOptions,
    ctx: GetVariableOptionsContext,
  ): Promise<{ data: VariableOption[] }> => {
    const labelName = replaceVariables(spec.labelName ?? '', ctx.variables).trim();
    if (labelName === '') {
      return { data: [] };
    }

    const listDatasourceSelectItems = await ctx.datasourceStore.listDatasourceSelectItems(ALERTMANAGER_DATASOURCE_KIND);
    const datasourceSelector =
      datasourceSelectValueToSelector(
        spec.datasource ?? DEFAULT_ALERTMANAGER,
        ctx.variables,
        listDatasourceSelectItems,
      ) ?? DEFAULT_ALERTMANAGER;
    const client = await ctx.datasourceStore.getDatasourceClient<AlertManagerClient>(datasourceSelector);

    const interpolatedFilters = spec.filters
      ?.map((filter) => replaceVariables(filter, ctx.variables).trim())
      .filter((filter) => filter !== '');

    const alerts = await client.getAlerts({
      filter: interpolatedFilters && interpolatedFilters.length > 0 ? interpolatedFilters : undefined,
      active: spec.active,
      silenced: spec.silenced,
      inhibited: spec.inhibited,
      unprocessed: spec.unprocessed,
    });

    const uniqueValues = new Set<string>();
    for (const alert of alerts) {
      const value = alert.labels?.[labelName];
      if (typeof value === 'string' && value !== '') {
        uniqueValues.add(value);
      }
    }

    const sortedValues = Array.from(uniqueValues).toSorted((a, b) => a.localeCompare(b));

    return {
      data: sortedValues.map((value) => ({ value, label: value })),
    };
  },
  dependsOn: (spec: AlertManagerLabelValuesVariableOptions) => {
    const datasourceVariables = isVariableDatasource(spec.datasource) ? parseVariables(spec.datasource ?? '') : [];
    const labelVariables = parseVariables(spec.labelName ?? '');
    const filterVariables = spec.filters?.flatMap((filter) => parseVariables(filter)) ?? [];

    return {
      variables: [...new Set([...datasourceVariables, ...labelVariables, ...filterVariables])],
    };
  },
  OptionsEditorComponent: AlertManagerLabelValuesVariableEditor,
  createInitialOptions: (): AlertManagerLabelValuesVariableOptions => ({ labelName: '' }),
};
