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

import { createConfigForPlugin } from '../rsbuild.shared';

export default createConfigForPlugin({
  name: 'AlertManager',
  rsbuildConfig: {
    server: { port: 3024 },
  },
  moduleFederation: {
    exposes: {
      './AlertManagerDatasource': './src/plugins/alertmanager-datasource.tsx',
      './AlertManagerAlertsQuery': './src/plugins/alertmanager-alerts-query/AlertManagerAlertsQuery.ts',
      './AlertManagerSilencesQuery': './src/plugins/alertmanager-silences-query/AlertManagerSilencesQuery.ts',
      './AlertManagerLabelValuesVariable':
        './src/plugins/alertmanager-label-values-variable/AlertManagerLabelValuesVariable.ts',
      './AlertTable': './src/plugins/alert-table/AlertTable.ts',
      './SilenceTable': './src/plugins/silence-table/SilenceTable.ts',
      './AlertManagerAlertsExplorer': './src/explore/AlertManagerAlertsExplorer.tsx',
      './AlertManagerSilencesExplorer': './src/explore/AlertManagerSilencesExplorer.tsx',
    },
    shared: {
      react: { requiredVersion: '^18.3.0 || ^19.0.0', singleton: true },
      'react/jsx-runtime': { requiredVersion: '^18.3.0 || ^19.0.0', singleton: true },
      'react-dom': { requiredVersion: '^18.3.0 || ^19.0.0', singleton: true },
      'date-fns': { singleton: true },
      lodash: { singleton: true },
      '@perses-dev/components': { singleton: true },
      '@perses-dev/plugin-system': { singleton: true },
      '@perses-dev/explore': { singleton: true },
      '@perses-dev/dashboards': { singleton: true },
      '@emotion/react': { requiredVersion: '^11.11.3', singleton: true },
      '@emotion/styled': { singleton: true },
      '@tanstack/react-query': { singleton: true },
      immer: { singleton: true },
    },
  },
});
