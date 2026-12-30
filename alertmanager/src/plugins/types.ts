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

import type { DatasourceSelectValue } from '@perses-dev/plugin-system';
import type { HTTPProxy } from '@perses-dev/spec';

import type { AlertManagerDatasourceSelector } from '../model/alertmanager-selectors';

/**
 * Datasource spec for the Alert Manager datasource plugin.
 */
export interface AlertManagerDatasourceSpec {
  directUrl?: string;
  proxy?: HTTPProxy;
}

/**
 * Query spec for the Alert Manager alerts query plugin.
 */
export interface AlertManagerAlertsQuerySpec {
  datasource?: DatasourceSelectValue<AlertManagerDatasourceSelector>;
  filters?: string[];
  active?: boolean;
  silenced?: boolean;
  inhibited?: boolean;
  unprocessed?: boolean;
  receiver?: string;
}

/**
 * Query spec for the Alert Manager silences query plugin.
 */
export interface AlertManagerSilencesQuerySpec {
  datasource?: DatasourceSelectValue<AlertManagerDatasourceSelector>;
  filters?: string[];
}

/**
 * Options for the Alert Manager label values variable plugin.
 */
export interface AlertManagerLabelValuesVariableOptions {
  datasource?: DatasourceSelectValue<AlertManagerDatasourceSelector>;
  labelName: string;
  filters?: string[];
  active?: boolean;
  silenced?: boolean;
  inhibited?: boolean;
  unprocessed?: boolean;
}
