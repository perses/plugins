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

import {
  Box,
  Button,
  IconButton,
  Menu,
  MenuItem,
  Slider,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from '@mui/material';
import type { FormatOptions } from '@perses-dev/components';
import { FormatControls, OptionsColorPicker } from '@perses-dev/components';
import { generateQueryNames, useDataQueriesContext } from '@perses-dev/plugin-system';
import { produce } from 'immer';
import CloseIcon from 'mdi-material-ui/Close';
import DeleteIcon from 'mdi-material-ui/DeleteOutline';
import AddIcon from 'mdi-material-ui/Plus';
import type { ReactElement } from 'react';
import React, { useCallback, useMemo, useRef, useState } from 'react';

import { ColorModeSelect } from './components/ColorModeSelect';
import { DEFAULT_COLOR_VALUE, SeriesColorsInput } from './components/SeriesColorsInput';
import type {
  QuerySettingsOptions,
  SeriesColor,
  TimeSeriesChartOptions,
  TimeSeriesChartOptionsEditorProps,
} from './time-series-chart-model';
import { DEFAULT_AREA_OPACITY, LINE_STYLE_CONFIG, OPACITY_CONFIG } from './time-series-chart-model';

const NO_INDEX_AVAILABLE = -1; // invalid array index value used to represent the fact that no query index is available

export function QuerySettingsEditor(props: TimeSeriesChartOptionsEditorProps): ReactElement {
  const { onChange, value } = props;
  const querySettingsList = value.querySettings;

  const handleQuerySettingsChange = (newQuerySettings: QuerySettingsOptions[]): void => {
    onChange(
      produce(value, (draft: TimeSeriesChartOptions) => {
        draft.querySettings = newQuerySettings;
      }),
    );
  };
  // Every time a new query settings input is added, we want to focus the recently added input
  const focusRef = useRef(false);
  const recentlyAddedInputRef = useCallback((input: HTMLInputElement | null): void => {
    if (!input || !focusRef.current) return;
    input.focus();
    focusRef.current = false;
  }, []);

  const handleQueryIndexChange = (e: React.ChangeEvent<HTMLInputElement>, i: number): void => {
    if (querySettingsList !== undefined) {
      handleQuerySettingsChange(
        produce(querySettingsList, (draft) => {
          const querySettings = draft?.[i];
          if (querySettings) {
            querySettings.queryIndex = parseInt(e.target.value);
          }
        }),
      );
    }
  };

  const handleColorModeChange = (e: React.ChangeEvent<HTMLInputElement>, i: number): void => {
    if (querySettingsList !== undefined) {
      handleQuerySettingsChange(
        produce(querySettingsList, (draft) => {
          if (draft !== undefined) {
            const querySettings = draft[i];
            if (querySettings) {
              const newColorMode = (e.target.value || undefined) as QuerySettingsOptions['colorMode'] | undefined;
              switch (newColorMode) {
                case undefined:
                  querySettings.colorMode = undefined;
                  querySettings.colorValue = undefined;
                  querySettings.seriesColors = undefined;
                  break;
                case 'series':
                  querySettings.colorMode = newColorMode;
                  querySettings.colorValue = undefined;
                  if (!querySettings.seriesColors || querySettings.seriesColors.length === 0) {
                    querySettings.seriesColors = [
                      { matcher: { type: 'name', value: '' }, colorValue: DEFAULT_COLOR_VALUE },
                    ];
                  }
                  break;
                default:
                  querySettings.colorMode = newColorMode;
                  querySettings.seriesColors = undefined;
                  querySettings.colorValue = querySettings.colorValue || DEFAULT_COLOR_VALUE;
                  break;
              }
            }
          }
        }),
      );
    }
  };

  const handleColorValueChange = (colorValue: string, i: number): void => {
    if (querySettingsList !== undefined) {
      handleQuerySettingsChange(
        produce(querySettingsList, (draft) => {
          if (draft !== undefined) {
            const querySettings = draft[i];
            if (querySettings) {
              querySettings.colorValue = colorValue;
            }
          }
        }),
      );
    }
  };

  const handleLineStyleChange = (lineStyle: string, i: number): void => {
    if (querySettingsList !== undefined) {
      handleQuerySettingsChange(
        produce(querySettingsList, (draft) => {
          if (draft !== undefined) {
            const querySettings = draft[i];
            if (querySettings) {
              querySettings.lineStyle = lineStyle as QuerySettingsOptions['lineStyle'];
            }
          }
        }),
      );
    }
  };

  const handleAreaOpacityChange = (_: Event, sliderValue: number | number[], i: number): void => {
    const newValue = Array.isArray(sliderValue) ? sliderValue[0] : sliderValue;
    if (querySettingsList !== undefined) {
      handleQuerySettingsChange(
        produce(querySettingsList, (draft) => {
          if (draft !== undefined) {
            const querySettings = draft[i];
            if (querySettings) {
              querySettings.areaOpacity = newValue;
            }
          }
        }),
      );
    }
  };

  // Helper function to update query settings at a specific index
  const updateQuerySettings = (i: number, updater: (qs: QuerySettingsOptions) => void): void => {
    if (querySettingsList !== undefined) {
      handleQuerySettingsChange(
        produce(querySettingsList, (draft) => {
          const qs = draft[i];
          if (qs) {
            updater(qs);
          }
        }),
      );
    }
  };

  const deleteQuerySettingsInput = (i: number): void => {
    if (querySettingsList !== undefined) {
      const updatedQuerySettingsList = produce(querySettingsList, (draft) => {
        draft.splice(i, 1);
      });
      handleQuerySettingsChange(updatedQuerySettingsList);
    }
  };

  const addColor = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.colorMode = 'fixed';
      qs.colorValue = DEFAULT_COLOR_VALUE;
    });
  };

  const removeColor = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.colorMode = undefined;
      qs.colorValue = undefined;
      qs.seriesColors = undefined;
    });
  };

  const handleSeriesColorsChange = (i: number, seriesColors: SeriesColor[]): void => {
    updateQuerySettings(i, (qs) => {
      qs.seriesColors = seriesColors;
    });
  };

  const addLineStyle = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.lineStyle = 'solid';
    });
  };

  const removeLineStyle = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.lineStyle = undefined;
    });
  };

  const addAreaOpacity = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.areaOpacity = DEFAULT_AREA_OPACITY;
    });
  };

  const removeAreaOpacity = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.areaOpacity = undefined;
    });
  };

  const addFormat = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.format = { unit: 'decimal', shortValues: true };
    });
  };

  const removeFormat = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.format = undefined;
    });
  };

  const addStack = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.stack = false;
    });
  };

  const removeStack = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.stack = undefined;
    });
  };

  const handleStackChange = (i: number, checked: boolean): void => {
    updateQuerySettings(i, (qs) => {
      qs.stack = checked;
    });
  };

  const handleFormatChange = (i: number, format?: FormatOptions): void => {
    updateQuerySettings(i, (qs) => {
      qs.format = format;
    });
  };

  const addNegativeY = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.negativeY = true;
    });
  };

  const removeNegativeY = (i: number): void => {
    updateQuerySettings(i, (qs) => {
      qs.negativeY = undefined;
    });
  };

  const { queryDefinitions } = useDataQueriesContext();
  const queryCount = queryDefinitions.length;
  const queryNames = useMemo(() => generateQueryNames(queryDefinitions), [queryDefinitions]);

  // Compute the list of query indexes for which query settings are not already defined.
  // This is to avoid already-booked indexes to still be selectable in the dropdown(s)
  const availableQueryIndexes = useMemo(() => {
    const bookedQueryIndexes = querySettingsList?.map((querySettings) => querySettings.queryIndex) ?? [];
    const allQueryIndexes = Array.from({ length: queryCount }, (_, i) => i);
    return allQueryIndexes.filter((_, queryIndex) => !bookedQueryIndexes.includes(queryIndex));
  }, [querySettingsList, queryCount]);

  const firstAvailableQueryIndex = useMemo(() => {
    return availableQueryIndexes[0] ?? NO_INDEX_AVAILABLE;
  }, [availableQueryIndexes]);

  const defaultQuerySettings: QuerySettingsOptions = {
    queryIndex: firstAvailableQueryIndex,
  };

  const addQuerySettingsInput = (): void => {
    focusRef.current = true;
    if (querySettingsList === undefined) {
      handleQuerySettingsChange([defaultQuerySettings]);
    } else {
      handleQuerySettingsChange(
        produce(querySettingsList, (draft) => {
          draft.push(defaultQuerySettings);
        }),
      );
    }
  };

  return (
    <Stack>
      {queryCount === 0 ? (
        <Typography mb={2} fontStyle="italic">
          No query defined
        </Typography>
      ) : (
        querySettingsList?.map((querySettings, i) => (
          <QuerySettingsInput
            inputRef={i === querySettingsList.length - 1 ? recentlyAddedInputRef : undefined}
            key={i}
            querySettings={querySettings}
            availableQueryIndexes={availableQueryIndexes}
            queryNames={queryNames}
            onQueryIndexChange={(e) => {
              handleQueryIndexChange(e, i);
            }}
            onColorModeChange={(e) => handleColorModeChange(e, i)}
            onColorValueChange={(color) => handleColorValueChange(color, i)}
            onLineStyleChange={(lineStyle) => handleLineStyleChange(lineStyle, i)}
            onAreaOpacityChange={(event, value) => handleAreaOpacityChange(event, value, i)}
            onDelete={() => {
              deleteQuerySettingsInput(i);
            }}
            onAddColor={() => addColor(i)}
            onRemoveColor={() => removeColor(i)}
            onSeriesColorsChange={(seriesColors) => handleSeriesColorsChange(i, seriesColors)}
            onAddLineStyle={() => addLineStyle(i)}
            onRemoveLineStyle={() => removeLineStyle(i)}
            onAddAreaOpacity={() => addAreaOpacity(i)}
            onRemoveAreaOpacity={() => removeAreaOpacity(i)}
            onAddFormat={() => addFormat(i)}
            onRemoveFormat={() => removeFormat(i)}
            onFormatChange={(format) => handleFormatChange(i, format)}
            onAddNegativeY={() => addNegativeY(i)}
            onRemoveNegativeY={() => removeNegativeY(i)}
            onAddStack={() => addStack(i)}
            onRemoveStack={() => removeStack(i)}
            onStackChange={(checked) => handleStackChange(i, checked)}
          />
        ))
      )}
      {queryCount > 0 && firstAvailableQueryIndex !== NO_INDEX_AVAILABLE && (
        <Button variant="contained" startIcon={<AddIcon />} sx={{ marginTop: 1 }} onClick={addQuerySettingsInput}>
          Add Query Settings
        </Button>
      )}
    </Stack>
  );
}

interface QuerySettingsInputProps {
  querySettings: QuerySettingsOptions;
  availableQueryIndexes: number[];
  queryNames: string[];
  onQueryIndexChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onColorModeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onColorValueChange: (colorValue: string) => void;
  onLineStyleChange: (lineStyle: string) => void;
  onAreaOpacityChange: (event: Event, value: number | number[]) => void;
  onDelete: () => void;
  inputRef?: React.Ref<HTMLInputElement>;
  // Optional control handlers
  onAddColor: () => void;
  onRemoveColor: () => void;
  onSeriesColorsChange: (seriesColors: SeriesColor[]) => void;
  onAddLineStyle: () => void;
  onRemoveLineStyle: () => void;
  onAddAreaOpacity: () => void;
  onRemoveAreaOpacity: () => void;
  onAddFormat: () => void;
  onRemoveFormat: () => void;
  onFormatChange: (format?: FormatOptions) => void;
  onAddNegativeY: () => void;
  onRemoveNegativeY: () => void;
  onAddStack: () => void;
  onRemoveStack: () => void;
  onStackChange: (checked: boolean) => void;
}

function QuerySettingsInput({
  querySettings: { queryIndex, colorMode, colorValue, seriesColors, lineStyle, areaOpacity, format, negativeY, stack },
  availableQueryIndexes,
  queryNames,
  onQueryIndexChange,
  onColorModeChange,
  onColorValueChange,
  onLineStyleChange,
  onAreaOpacityChange,
  onDelete,
  inputRef,
  onAddColor,
  onRemoveColor,
  onSeriesColorsChange,
  onAddLineStyle,
  onRemoveLineStyle,
  onAddAreaOpacity,
  onRemoveAreaOpacity,
  onAddFormat,
  onRemoveFormat,
  onFormatChange,
  onAddNegativeY,
  onRemoveNegativeY,
  onAddStack,
  onRemoveStack,
  onStackChange,
}: QuerySettingsInputProps): ReactElement {
  // current query index should also be selectable
  const selectableQueryIndexes = availableQueryIndexes.concat(queryIndex).toSorted((a, b) => a - b);

  // State for dropdown menu
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  // Calculate available options
  const availableOptions = useMemo(() => {
    const options = [];
    if (!colorMode) options.push({ key: 'color', label: 'Color', action: onAddColor });
    if (!lineStyle) options.push({ key: 'lineStyle', label: 'Line Style', action: onAddLineStyle });
    if (areaOpacity === undefined) options.push({ key: 'opacity', label: 'Opacity', action: onAddAreaOpacity });
    if (format === undefined) options.push({ key: 'format', label: 'Format', action: onAddFormat });
    if (!negativeY) options.push({ key: 'negativeY', label: 'Negative Y', action: onAddNegativeY });
    if (stack === undefined) options.push({ key: 'stack', label: 'Stack', action: onAddStack });
    return options;
  }, [
    colorMode,
    lineStyle,
    areaOpacity,
    format,
    negativeY,
    stack,
    onAddColor,
    onAddLineStyle,
    onAddAreaOpacity,
    onAddFormat,
    onAddNegativeY,
    onAddStack,
  ]);

  const handleAddMenuClick = (event: React.MouseEvent<HTMLElement>): void => {
    if (availableOptions.length === 1 && availableOptions[0]) {
      // If only one option left, add it directly
      availableOptions[0].action();
    } else {
      // Show dropdown
      setAnchorEl(event.currentTarget);
    }
  };

  const handleMenuClose = (): void => {
    setAnchorEl(null);
  };

  const handleMenuItemClick = (action: () => void): void => {
    action();
    handleMenuClose();
  };

  return (
    <Stack
      sx={{
        borderBottom: '1px solid',
        borderColor: 'divider',
        borderRadius: 1,
        p: 2,
        display: 'flex',
        flexWrap: 'nowrap',
        flexDirection: 'row',
      }}
    >
      <Stack direction="row" alignItems="center" sx={{ flexWrap: 'wrap', gap: 2, flexGrow: 1 }}>
        {/* Query Index Selection */}
        <TextField
          select
          inputRef={inputRef}
          value={queryIndex}
          label="Query"
          onChange={onQueryIndexChange}
          sx={{ minWidth: '75px' }}
        >
          {selectableQueryIndexes.map((qi) => (
            <MenuItem key={`query-${qi}`} value={qi}>
              {queryNames[qi] ?? `#${qi + 1}`}
            </MenuItem>
          ))}
        </TextField>

        {/* Color section */}
        {colorMode && (
          <SettingsSection label="Color" onRemove={onRemoveColor}>
            {colorMode === 'series' ? (
              <Stack spacing={1}>
                <ColorModeSelect value={colorMode} onChange={onColorModeChange} />
                <SeriesColorsInput value={seriesColors ?? []} onChange={onSeriesColorsChange} />
              </Stack>
            ) : (
              <>
                <ColorModeSelect value={colorMode} onChange={onColorModeChange} />
                <OptionsColorPicker
                  label={queryNames[queryIndex] ?? `Query n°${queryIndex + 1}`}
                  color={colorValue || DEFAULT_COLOR_VALUE}
                  onColorChange={onColorValueChange}
                />
              </>
            )}
          </SettingsSection>
        )}

        {/* Line Style section */}
        {lineStyle && (
          <SettingsSection label="Line Style" onRemove={onRemoveLineStyle}>
            <ToggleButtonGroup
              color="primary"
              exclusive
              value={lineStyle}
              onChange={(__, newValue) => {
                if (newValue !== null) {
                  onLineStyleChange(newValue);
                }
              }}
              size="small"
            >
              {Object.entries(LINE_STYLE_CONFIG).map(([styleValue, config]) => (
                <ToggleButton key={styleValue} value={styleValue} aria-label={`${styleValue} line style`}>
                  {config.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            {/* Spacer to push delete button to the right */}
            <Box sx={{ flexGrow: 1 }} />
          </SettingsSection>
        )}

        {/* Area Opacity section */}
        {areaOpacity !== undefined && (
          <SettingsSection label="Opacity" onRemove={onRemoveAreaOpacity}>
            {/* Spacer as I don't want to add a prop to SettingsSection for left-padding just for that case.. */}
            <Box />
            <Slider
              value={areaOpacity}
              valueLabelDisplay="auto"
              step={OPACITY_CONFIG.step}
              marks
              min={OPACITY_CONFIG.min}
              max={OPACITY_CONFIG.max}
              onChange={onAreaOpacityChange}
              sx={{ flexGrow: 1 }}
            />
          </SettingsSection>
        )}

        {/* Format section */}
        {format !== undefined && (
          <SettingsSection label="Format" onRemove={onRemoveFormat}>
            <Box sx={{ minWidth: '180px', display: 'flex', gap: 1, flexDirection: 'column' }}>
              <FormatControls value={format} onChange={onFormatChange} />
            </Box>
          </SettingsSection>
        )}

        {/* Negative Y section (presence-only flag) */}
        {negativeY && (
          <SettingsSection label="Negative Y" onRemove={onRemoveNegativeY}>
            <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1, py: 0.5 }}>
              Series rendered below the X axis
            </Typography>
          </SettingsSection>
        )}

        {/* Stack section */}
        {stack !== undefined && (
          <SettingsSection label="Stack" onRemove={onRemoveStack}>
            <Switch
              checked={stack}
              onChange={(e) => onStackChange(e.target.checked)}
              slotProps={{ input: { 'aria-label': 'stack override' } }}
            />
            <Box sx={{ flexGrow: 1 }} />
          </SettingsSection>
        )}

        {/* Add Options Button - only show if there are available options */}
        {availableOptions.length > 0 && (
          <>
            <IconButton onClick={handleAddMenuClick} aria-label="Add option">
              <AddIcon />
            </IconButton>

            {/* Dropdown Menu */}
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={handleMenuClose}
              anchorOrigin={{
                vertical: 'bottom',
                horizontal: 'left',
              }}
            >
              {availableOptions.map((option) => (
                <MenuItem
                  key={option.key}
                  onClick={() => handleMenuItemClick(option.action)}
                  sx={{ minWidth: '120px' }}
                >
                  <AddIcon sx={{ mr: 1, fontSize: '1rem' }} />
                  {option.label}
                </MenuItem>
              ))}
            </Menu>
          </>
        )}
      </Stack>
      {/* Delete Button for this query settings */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <IconButton
          aria-label={`delete settings for ${queryNames[queryIndex] ?? `query n°${queryIndex + 1}`}`}
          onClick={onDelete}
        >
          <DeleteIcon />
        </IconButton>
      </Box>
    </Stack>
  );
}

interface SettingsSectionProps {
  label: string;
  children: React.ReactNode;
  onRemove: () => void;
}

function SettingsSection(props: SettingsSectionProps): ReactElement {
  const { label, children, onRemove } = props;
  const theme = useTheme();

  return (
    <Box sx={{ position: 'relative', minWidth: '250px' }}>
      <Typography
        variant="caption"
        sx={{
          position: 'absolute',
          top: -8,
          left: 12,
          backgroundColor: theme.palette.background.code,
          px: 0.5,
          color: 'text.secondary',
          zIndex: 1,
        }}
      >
        {label}
      </Typography>
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 1,
          p: 1,
        }}
      >
        {children}
        <IconButton size="small" onClick={onRemove} aria-label={`Remove ${label}`}>
          <CloseIcon />
        </IconButton>
      </Stack>
    </Box>
  );
}
