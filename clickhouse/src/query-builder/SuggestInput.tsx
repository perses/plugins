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

import type { SxProps, Theme } from '@mui/material';
import { Autocomplete, Box, TextField, Typography } from '@mui/material';
import type { HTMLAttributes, Key, ReactElement, ReactNode } from 'react';
import { useState } from 'react';

import { useDraftText } from '../components/use-draft-text';

/** A value suggested by an input: a column, a key of a map column, a value of a column... */
export interface SuggestOption {
  value: string;
  /** Title of the group the option is listed under. Options of a group must follow each other. */
  group?: string;
  /** Short description displayed next to the value, such as the type of a column. */
  hint?: string;
}

interface SuggestProps {
  label: string;
  options: SuggestOption[];
  placeholder?: string;
  isLoading?: boolean;
  isReadonly?: boolean;
  error?: boolean;
  helperText?: ReactNode;
  /** Called when the list of the suggestions opens, to load them only once they are needed. */
  onOpen?: () => void;
  sx?: SxProps<Theme>;
}

export interface SuggestInputProps extends SuggestProps {
  value: string;
  /** Called with the text when a suggestion is chosen, on Enter, and when the input loses the focus. */
  onChange: (next: string) => void;
}

export interface SuggestListInputProps extends SuggestProps {
  value: string[];
  onChange: (next: string[]) => void;
}

interface OptionIndex {
  values: string[];
  byValue: Map<string, SuggestOption>;
  /** Returns the group of an option, when the options are grouped. */
  groupBy: ((value: string) => string) | undefined;
}

function indexOptions(options: SuggestOption[]): OptionIndex {
  const byValue = new Map(options.map((option) => [option.value, option]));
  const isGrouped = options.some((option) => option.group !== undefined);
  return {
    values: [...byValue.keys()],
    byValue,
    groupBy: isGrouped ? (value: string): string => byValue.get(value)?.group ?? '' : undefined,
  };
}

function renderOption(
  props: HTMLAttributes<HTMLLIElement> & { key: Key },
  value: string,
  option: SuggestOption | undefined,
): ReactElement {
  const { key, ...itemProps } = props;
  return (
    <Box component="li" key={key} {...itemProps} sx={{ gap: 1 }}>
      <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
        {value}
      </Typography>
      {option?.hint ? (
        <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: '50%', flexShrink: 0 }}>
          {option.hint}
        </Typography>
      ) : null}
    </Box>
  );
}

/**
 * SuggestInput is a text input suggesting values, such as the columns of a table, while accepting any text: an
 * expression, a variable... Like the other fields of the query editors, it saves its text when it loses the focus
 * rather than on every keystroke.
 */
export function SuggestInput(props: SuggestInputProps): ReactElement {
  const { label, value, options, onChange, placeholder, isLoading, isReadonly, error, helperText, onOpen, sx } = props;
  const { draft, setDraft, commit } = useDraftText(value, onChange);
  const { values, byValue, groupBy } = indexOptions(options);

  return (
    <Autocomplete<string, false, false, true>
      freeSolo
      size="small"
      fullWidth
      sx={sx}
      options={values}
      groupBy={groupBy}
      value={value === '' ? null : value}
      inputValue={draft}
      onInputChange={(_event, text) => setDraft(text)}
      onChange={(event, next, reason) => {
        // An emptied input is a text being typed, saved like any other one: when the input loses the focus.
        if (reason === 'clear' && event.type === 'change') return;
        onChange(next ?? '');
      }}
      onBlur={commit}
      onOpen={onOpen}
      loading={isLoading}
      readOnly={isReadonly}
      renderOption={(optionProps, option) => renderOption(optionProps, option, byValue.get(option))}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={placeholder}
          error={error}
          helperText={helperText}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      )}
    />
  );
}

/** SuggestListInput edits a list of texts, such as the columns of a query, suggesting values while accepting any. */
export function SuggestListInput(props: SuggestListInputProps): ReactElement {
  const { label, value, options, onChange, placeholder, isLoading, isReadonly, error, helperText, onOpen, sx } = props;
  const [text, setText] = useState('');
  const { values, byValue, groupBy } = indexOptions(options);

  // The text being typed is added to the list when the input loses the focus, as when Enter is pressed.
  const handleBlur = (): void => {
    const added = text.trim();
    setText('');
    if (added !== '' && !value.includes(added)) onChange([...value, added]);
  };

  return (
    <Autocomplete<string, true, false, true>
      multiple
      freeSolo
      size="small"
      fullWidth
      sx={sx}
      options={values}
      groupBy={groupBy}
      value={value}
      inputValue={text}
      onInputChange={(_event, next) => setText(next)}
      onChange={(_event, next) => onChange(next.map((item) => item.trim()).filter((item) => item !== ''))}
      onBlur={handleBlur}
      onOpen={onOpen}
      loading={isLoading}
      readOnly={isReadonly}
      renderOption={(optionProps, option) => renderOption(optionProps, option, byValue.get(option))}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={value.length === 0 ? placeholder : undefined}
          error={error}
          helperText={helperText}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      )}
    />
  );
}
