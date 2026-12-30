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

import type { DatasourceEditorProps } from '@perses-dev/plugin-system';
import { HTTPSettingsEditor } from '@perses-dev/plugin-system';
import type { ReactElement } from 'react';

import type { IoTDBDatasourceSpec } from './iotdb-datasource-types';

export type IoTDBDatasourceEditorProps = DatasourceEditorProps<IoTDBDatasourceSpec>;

const initialSpecDirect: IoTDBDatasourceSpec = {
  directUrl: '',
};

const initialSpecProxy: IoTDBDatasourceSpec = {
  proxy: {
    kind: 'HTTPProxy',
    spec: {
      allowedEndpoints: [
        {
          endpointPattern: '/rest/table/v1/query',
          method: 'POST',
        },
        {
          endpointPattern: '/ping',
          method: 'GET',
        },
      ],
      url: '',
    },
  },
};

export function IoTDBDatasourceEditor(props: IoTDBDatasourceEditorProps): ReactElement {
  const { value, onChange, isReadonly, testConnection } = props;

  return (
    <HTTPSettingsEditor
      value={value}
      onChange={onChange}
      isReadonly={isReadonly}
      testConnection={testConnection}
      initialSpecDirect={initialSpecDirect}
      initialSpecProxy={initialSpecProxy}
    />
  );
}
