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

import type { TimeSeriesChartVisualOptions } from '../time-series-chart-model';
import { CATEGORICAL_PALETTE_SCHEMES } from '../time-series-chart-model';
import type { SeriesColorProps } from './palette-gen';
import { getSeriesColor, getAutoPaletteColor, getCategoricalPaletteColor } from './palette-gen';

describe('getSeriesColor', () => {
  const fallbackColor = '#000';
  const testCategoricalPalette = [
    '#56B4E9', // lt blue
    '#009E73', // med green
    '#0072B2', // dk blue
    '#CC79A7', // lt purple
    '#F0E442', // yellow
    '#E69F00', // orange
    '#D55E00', // red
  ];
  const testSeriesName = 'Test series name';
  const testSeriesNameGeneratedColor = 'hsla(27.48,50%,50%,0.9)';

  it('should return the first color from default Categorical palette', () => {
    const props: SeriesColorProps = {
      defaultCategoricalPalette: testCategoricalPalette,
      visual: {
        palette: {
          mode: 'categorical',
        },
      },
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
    };
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual(testCategoricalPalette[0]);
  });

  it('should return different colors for different seriesIndex values in Categorical palette', () => {
    const makeProps = (seriesIndex: number): SeriesColorProps => ({
      defaultCategoricalPalette: testCategoricalPalette,
      visual: { palette: { mode: 'categorical' } },
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex,
    });
    expect(getSeriesColor(makeProps(0))).toEqual('#56B4E9');
    expect(getSeriesColor(makeProps(6))).toEqual('#D55E00');
  });

  it('should return color from the generative Auto palette when visual option is defined', () => {
    const visualOptionAuto: TimeSeriesChartVisualOptions = {
      palette: {
        mode: 'auto',
      },
    };
    const props: SeriesColorProps = {
      defaultCategoricalPalette: testCategoricalPalette,
      visual: visualOptionAuto,
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
    };
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual(testSeriesNameGeneratedColor);
  });

  it('should return color from the Categorical palette when visual option is defined', () => {
    const visualOptionCategorical: TimeSeriesChartVisualOptions = {
      palette: {
        mode: 'categorical',
      },
    };
    const props: SeriesColorProps = {
      defaultCategoricalPalette: testCategoricalPalette,
      visual: visualOptionCategorical,
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
    };
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual(testCategoricalPalette[0]);
  });

  it('should return a color from a named categorical scheme when name is set', () => {
    const props: SeriesColorProps = {
      defaultCategoricalPalette: testCategoricalPalette,
      visual: { palette: { mode: 'categorical', name: 'category10' } },
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
    };
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual('#1f77b4');
    expect(CATEGORICAL_PALETTE_SCHEMES.category10).toContain(paletteColor);
    expect(testCategoricalPalette).not.toContain(paletteColor);
  });

  it('should return Auto generated color when the Categorical palette is undefined', () => {
    const props = {
      defaultCategoricalPalette: undefined,
      visual: { palette: { mode: 'categorical' } },
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
    } as unknown as SeriesColorProps;
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual(testSeriesNameGeneratedColor);
  });

  it('should return color set in querySettings when colorMode=fixed & queryHasMultipleResults=true', () => {
    const visualOptionSingleSeriesOverride: TimeSeriesChartVisualOptions = {
      palette: {
        mode: 'auto',
      },
    };
    const props: SeriesColorProps = {
      defaultCategoricalPalette: testCategoricalPalette,
      visual: visualOptionSingleSeriesOverride,
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
      querySettings: {
        queryIndex: 0,
        colorMode: 'fixed',
        colorValue: '#000',
      },
      queryHasMultipleResults: true,
    };
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual('#000');
  });

  it('should return color set in querySettings when colorMode=fixed & queryHasMultipleResults=false', () => {
    const visualOptionSingleSeriesOverride: TimeSeriesChartVisualOptions = {
      palette: {
        mode: 'auto',
      },
    };
    const props: SeriesColorProps = {
      defaultCategoricalPalette: testCategoricalPalette,
      visual: visualOptionSingleSeriesOverride,
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
      querySettings: {
        queryIndex: 0,
        colorMode: 'fixed',
        colorValue: '#000',
      },
      queryHasMultipleResults: false,
    };
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual('#000');
  });

  it('should fallback to regular palette instead of using querySettings when colorMode=fixed-single & queryHasMultipleResults=true', () => {
    const visualOptionSingleSeriesOverride: TimeSeriesChartVisualOptions = {
      palette: {
        mode: 'auto',
      },
    };
    const props: SeriesColorProps = {
      defaultCategoricalPalette: testCategoricalPalette,
      visual: visualOptionSingleSeriesOverride,
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
      querySettings: {
        queryIndex: 0,
        colorMode: 'fixed-single',
        colorValue: '#000',
      },
      queryHasMultipleResults: true,
    };
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual('hsla(27.48,50%,50%,0.9)');
  });

  it('should return color set in querySettings when colorMode=fixed & queryHasMultipleResults=false', () => {
    const visualOptionSingleSeriesOverride: TimeSeriesChartVisualOptions = {
      palette: {
        mode: 'auto',
      },
    };
    const props: SeriesColorProps = {
      defaultCategoricalPalette: testCategoricalPalette,
      visual: visualOptionSingleSeriesOverride,
      muiPrimaryColor: fallbackColor,
      seriesName: testSeriesName,
      seriesIndex: 0,
      querySettings: {
        queryIndex: 0,
        colorMode: 'fixed-single',
        colorValue: '#000',
      },
      queryHasMultipleResults: false,
    };
    const paletteColor = getSeriesColor(props);
    expect(paletteColor).toEqual('#000');
  });
  it.each(['fixed', 'fixed-single'] as const)('falls through when %s has an empty color', (colorMode) => {
    expect(
      getSeriesColor({
        defaultCategoricalPalette: testCategoricalPalette,
        visual: { palette: { mode: 'categorical' } },
        muiPrimaryColor: fallbackColor,
        seriesName: testSeriesName,
        seriesIndex: 0,
        querySettings: { queryIndex: 0, colorMode, colorValue: '' },
      }),
    ).toEqual(testCategoricalPalette[0]);
  });

  describe('seriesColors', () => {
    const makeProps = (
      seriesColors: NonNullable<SeriesColorProps['querySettings']>['seriesColors'],
      overrides?: Partial<SeriesColorProps>,
    ): SeriesColorProps => ({
      defaultCategoricalPalette: testCategoricalPalette,
      visual: { palette: { mode: 'auto' } },
      muiPrimaryColor: fallbackColor,
      seriesName: 'p99',
      seriesIndex: 0,
      querySettings: { queryIndex: 0, colorMode: 'series', seriesColors },
      ...overrides,
    });

    it('matches a series by exact name', () => {
      const props = makeProps([{ matcher: { type: 'name', value: 'p99' }, colorValue: '#abcdef' }]);
      expect(getSeriesColor(props)).toEqual('#abcdef');
    });

    it('matches a series by name regex', () => {
      const props = makeProps([{ matcher: { type: 'name', value: '^p9', regex: true }, colorValue: '#abcdef' }]);
      expect(getSeriesColor(props)).toEqual('#abcdef');
    });

    it('falls through on an exact name mismatch', () => {
      const props = makeProps([{ matcher: { type: 'name', value: 'p50' }, colorValue: '#abcdef' }]);
      // No series color matched, so the Auto palette generates a color from the name.
      expect(getSeriesColor(props)).toEqual(getAutoPaletteColor('p99', fallbackColor));
    });

    it('falls through on an invalid regex without throwing', () => {
      const props = makeProps([{ matcher: { type: 'name', value: '(', regex: true }, colorValue: '#abcdef' }]);
      expect(() => getSeriesColor(props)).not.toThrow();
      expect(getSeriesColor(props)).toEqual(getAutoPaletteColor('p99', fallbackColor));
    });

    it('matches a series by label value', () => {
      const props = makeProps([{ matcher: { type: 'label', name: 'le', value: '0.99' }, colorValue: '#abcdef' }], {
        seriesLabels: { le: '0.99' },
      });
      expect(getSeriesColor(props)).toEqual('#abcdef');
    });

    it('falls through on a label mismatch', () => {
      const props = makeProps([{ matcher: { type: 'label', name: 'le', value: '0.5' }, colorValue: '#abcdef' }], {
        seriesLabels: { le: '0.99' },
      });
      expect(getSeriesColor(props)).toEqual(getAutoPaletteColor('p99', fallbackColor));
    });

    it('applies the first matching series color when several match', () => {
      const props = makeProps([
        { matcher: { type: 'name', value: 'p99' }, colorValue: '#111111' },
        { matcher: { type: 'name', value: '^p9', regex: true }, colorValue: '#222222' },
      ]);
      expect(getSeriesColor(props)).toEqual('#111111');
    });

    it('preserves an empty color from the first matching series color', () => {
      const props = makeProps([
        { matcher: { type: 'name', value: 'p99' }, colorValue: '' },
        { matcher: { type: 'name', value: 'p99' }, colorValue: '#222222' },
      ]);
      expect(getSeriesColor(props)).toEqual('');
    });

    it('falls through to the palette when series colors are absent', () => {
      expect(getSeriesColor(makeProps(undefined))).toEqual(getAutoPaletteColor('p99', fallbackColor));
    });

    it('falls through to the palette when colorMode is not series', () => {
      const props = makeProps([{ matcher: { type: 'name', value: 'p99' }, colorValue: '#abcdef' }], {
        querySettings: {
          queryIndex: 0,
          seriesColors: [{ matcher: { type: 'name', value: 'p99' }, colorValue: '#abcdef' }],
        },
      });
      expect(getSeriesColor(props)).toEqual(getAutoPaletteColor('p99', fallbackColor));
    });
  });
});

describe('getCategoricalPaletteColor', () => {
  const fallbackColor = '#ff0000';

  it('should return 1st color in Categorical palette', () => {
    const paletteColor = getCategoricalPaletteColor(['#fff', '000', '#111', '#222', '#333'], 0, fallbackColor);
    expect(paletteColor).toEqual('#fff');
  });

  it('should return 3rd color in Categorical palette', () => {
    const paletteColor = getCategoricalPaletteColor(['#fff', '000', '#111', '#222', '#333'], 2, fallbackColor);
    expect(paletteColor).toEqual('#111');
  });

  it('should repeat color after looping through entire palette', () => {
    const paletteColor = getCategoricalPaletteColor(['#fff', '000', '#111', '#222', '#333'], 5, fallbackColor);
    expect(paletteColor).toEqual('#fff');
  });

  it('should return fallback color when palette is empty', () => {
    const paletteColor = getCategoricalPaletteColor([], 0, fallbackColor);
    expect(paletteColor).toEqual(fallbackColor);
  });
});

describe('getAutoPaletteColor', () => {
  const fallbackColor = '#ff0000';
  it('should auto generate a color from the series name', () => {
    const generatedColor = getAutoPaletteColor('Incoming Writes per second', fallbackColor);
    expect(generatedColor).toEqual('hsla(246.82,65%,65%,0.9)');
  });

  it('should generate a unique color from the series name', () => {
    const generatedColor = getAutoPaletteColor(
      'node_memory_Buffers_bytes{env="demo",instance="demo.do.prometheus.io:9100",job="node"}',
      fallbackColor,
    );
    expect(generatedColor).toEqual('hsla(128.97,50%,35%,0.9)');
  });
});
