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

import { Stack, TextField, Button, IconButton } from '@mui/material';
import { produce } from 'immer';
import { TrashCan as TrashIcon } from 'mdi-material-ui';
import type { ReactElement } from 'react';

type MatcherEditorProps = {
  matchers: string[];
  onChange: (matchers: string[]) => void;
  isReadonly?: boolean;
};

export function MatcherEditor({ matchers, onChange, isReadonly }: MatcherEditorProps): ReactElement {
  return (
    <Stack spacing={1} mb={2}>
      {matchers.map((matcher, index) => (
        <Stack key={index} direction="row" alignItems="center">
          <TextField
            fullWidth
            label="Stream Selector"
            value={matcher}
            slotProps={{
              input: {
                readOnly: isReadonly,
              },
            }}
            onChange={(e) => {
              const newMatchers = produce(matchers, (draft) => {
                draft[index] = e.target.value;
              });
              onChange(newMatchers);
            }}
          />
          <IconButton
            onClick={() => {
              const newMatchers = produce(matchers, (draft) => {
                draft.splice(index, 1);
              });
              onChange(newMatchers);
            }}
            disabled={isReadonly}
          >
            <TrashIcon />
          </IconButton>
        </Stack>
      ))}
      <Button
        fullWidth={false}
        color="secondary"
        variant="outlined"
        onClick={() => {
          const newMatchers = produce(matchers, (draft) => {
            draft.push('');
          });
          onChange(newMatchers);
        }}
        disabled={isReadonly}
      >
        Add Stream Selector
      </Button>
    </Stack>
  );
}
