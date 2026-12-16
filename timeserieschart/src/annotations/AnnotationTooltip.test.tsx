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

import type { CursorCoordinates } from '@perses-dev/components';
import { ChartsProvider, testChartsTheme, UNPIN_TOOLTIP_HELP_TEXT } from '@perses-dev/components';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { TimeSeriesAnnotation } from '../utils/annotation';
import { AnnotationTooltip } from './AnnotationTooltip';

const ANNOTATION: TimeSeriesAnnotation = { name: 'deployments', start: 1700000000000, title: 'Deploy v1.2.3' };

const PINNED_POS: CursorCoordinates = {
  page: { x: 100, y: 100 },
  client: { x: 100, y: 100 },
  plotCanvas: { x: 50, y: 50 },
  target: null,
};

function renderTooltip(
  wrapper?: (children: ReactElement) => ReactElement,
  props: { enablePinning?: boolean; onUnpinClick?: () => void } = {},
): void {
  const tooltip = (
    <AnnotationTooltip
      annotation={ANNOTATION}
      formatWithUserTimeZone={(date) => date.toISOString()}
      pinnedPos={PINNED_POS}
      {...props}
    />
  );
  render(wrapper ? wrapper(tooltip) : tooltip);
  // The tooltip is positioned once the mouse position is known.
  fireEvent.mouseMove(window, { pageX: 10, pageY: 10, clientX: 10, clientY: 10 });
}

function getTooltipElement(): HTMLElement {
  return screen.getByRole('tooltip');
}

describe('AnnotationTooltip', () => {
  describe('stacking of a pinned tooltip', () => {
    it('stays below the dashboard chrome by default', () => {
      renderTooltip();
      expect(getTooltipElement()).toHaveStyle({ zIndex: '3' });
    });

    it('uses the pinnedTooltipZIndex of the ChartsProvider', () => {
      // As in the panel editor preview, where the pinned tooltip must stack above the editor drawer.
      renderTooltip((children) => (
        <ChartsProvider chartsTheme={testChartsTheme} pinnedTooltipZIndex={1201}>
          {children}
        </ChartsProvider>
      ));
      expect(getTooltipElement()).toHaveStyle({ zIndex: '1201' });
    });
  });

  describe('unpinning', () => {
    it('offers an unpin control on a pinned tooltip when pinning is disabled', () => {
      // As in the panel editor preview, where the ChartsProvider disables pinning but an annotation marker click still pins.
      const onUnpinClick = vi.fn();
      renderTooltip(undefined, { enablePinning: false, onUnpinClick });
      fireEvent.click(screen.getByRole('button', { name: UNPIN_TOOLTIP_HELP_TEXT }));
      expect(onUnpinClick).toHaveBeenCalledTimes(1);
    });
  });
});
