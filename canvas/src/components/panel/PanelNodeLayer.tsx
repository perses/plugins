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

import { Tooltip } from '@mui/material';
import { sanitizeUrl } from '@perses-dev/components';
import type { VariableStateMap } from '@perses-dev/components';
import { replaceVariablesInString, useAllVariableValues } from '@perses-dev/plugin-system';
import type { TimeSeries } from '@perses-dev/spec';
import type { ReactElement } from 'react';
import { useCallback, useMemo, useState } from 'react';

import { useCanvasTheme } from '../../hooks/useCanvasTheme';
import type { CanvasSpec, Menu, NodeSpec } from '../../model';
import { colorFromThresholds, interpolateLabel } from '../../utils/panelUtils';
import { NodeRenderer } from '../shared/NodeRenderer';
import { ItemMenu } from './ItemMenu';

const POINTER_STYLE = { cursor: 'pointer' };

/** Keyboard and accessibility props for the element that takes focus: the anchor or the node group. */
interface FocusProps {
  tabIndex?: number;
  role?: React.AriaRole;
  'aria-label'?: string;
  'aria-haspopup'?: 'menu';
  onKeyDown?: (event: React.KeyboardEvent<Element>) => void;
}

/**
 * Expands dashboard variables in a url, then keeps it only if it is safe to follow. The check comes
 * last because a variable can supply the scheme (e.g. javascript:).
 */
function resolveUrl(url: string | undefined, variableValues: VariableStateMap): string | undefined {
  if (!url) return undefined;
  return sanitizeUrl(replaceVariablesInString(url, variableValues)) || undefined;
}

interface PanelNodeProps {
  node: NodeSpec;
  defaultFill: string;
  rectProps: React.SVGProps<SVGRectElement>;
  labelOverride: string | undefined;
  fillOverride: string | undefined;
  /** The node's url with dashboard variables interpolated, if it is safe to follow. */
  href: string | undefined;
  onOpenMenu: (menu: Menu, at: { x: number; y: number }, viaKeyboard?: boolean) => void;
}

function PanelNode({
  node,
  defaultFill,
  rectProps,
  labelOverride,
  fillOverride,
  href,
  onOpenMenu,
}: PanelNodeProps): ReactElement {
  const { menu } = node;

  const handleContextMenu = useCallback(
    (event: React.MouseEvent): void => {
      if (!menu?.items.length) return;
      // Replace the browser menu: the item's own actions are what the user wants here.
      event.preventDefault();
      onOpenMenu(menu, { x: event.clientX, y: event.clientY });
    },
    [menu, onOpenMenu],
  );

  // Keyboard equivalent of the context menu: Shift+F10 or the Menu key (and Enter on a node that
  // has no link to follow), opening at the node since there is no pointer position.
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<Element>): void => {
      if (!menu?.items.length) return;
      const isMenuKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
      if (!isMenuKey && !(event.key === 'Enter' && href === undefined)) return;
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      onOpenMenu(menu, { x: box.left + box.width / 2, y: box.top + box.height / 2 }, true);
    },
    [menu, href, onOpenMenu],
  );

  const hasMenu = !!menu?.items.length;
  // Keyboard focus lands on the anchor for a link, and otherwise on the node group itself, so the
  // focusable element is also the one that carries the keyboard handler, menu semantics and tooltip
  // description. The node's status is part of its name: severity is otherwise conveyed by colour
  // and a decorative glyph alone, invisible to screen readers.
  const name = labelOverride ?? node.label ?? node.id;
  const accessibleName = node.status ? `${name} (${node.status})` : name;
  // Deliberately narrow so the same props spread onto both the anchor and the node group: the
  // generic SVGProps<SVGGElement> carries an SVGGElement ref that an anchor cannot accept.
  const focusProps = useMemo((): FocusProps => {
    if (href !== undefined) {
      // The anchor is a focus stop already; it only needs the menu semantics and handler.
      return hasMenu ? { 'aria-haspopup': 'menu' as const, onKeyDown: handleKeyDown } : {};
    }
    // A node with a menu or tooltip needs its own focus stop, with a name, so keyboard users can
    // reach it and screen readers announce it. A plain node stays unfocusable, as before.
    if (!hasMenu && !node.tooltip) return {};
    const props: FocusProps = {
      tabIndex: 0,
      role: hasMenu ? 'button' : 'img',
      'aria-label': accessibleName,
    };
    if (hasMenu) {
      props['aria-haspopup'] = 'menu';
      props.onKeyDown = handleKeyDown;
    }
    return props;
  }, [href, hasMenu, node.tooltip, accessibleName, handleKeyDown]);
  // Pointer affordances for anything that acts. When a tooltip wraps the node, focus sits on the
  // wrapper below, so the node group keeps only the pointer props.
  const pointerProps = href !== undefined || hasMenu ? { onContextMenu: handleContextMenu, style: POINTER_STYLE } : {};
  const groupProps = node.tooltip === undefined ? { ...pointerProps, ...focusProps } : pointerProps;

  const rendered = (
    <NodeRenderer
      node={node}
      defaultFill={defaultFill}
      groupProps={groupProps}
      rectProps={rectProps}
      labelOverride={labelOverride}
      fillOverride={fillOverride}
    />
  );

  const tooltipProps = { title: node.tooltip, placement: 'top' as const, describeChild: true };
  if (node.tooltip === undefined) {
    // Only tooltipped nodes get a wrapper, so nodes without one keep today's DOM exactly.
    if (href !== undefined) {
      // The same behaviour as before these features existed: a node url opens a new tab, safely.
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" aria-label={accessibleName} {...focusProps}>
          {rendered}
        </a>
      );
    }
    return rendered;
  }
  if (href !== undefined) {
    // The Tooltip's child is the focusable element (the anchor here, the wrapper group below), so
    // its listeners and description land where focus does.
    return (
      <Tooltip {...tooltipProps}>
        <a href={href} target="_blank" rel="noopener noreferrer" aria-label={accessibleName} {...focusProps}>
          {rendered}
        </a>
      </Tooltip>
    );
  }
  // The wrapper takes focus for a tooltipped linkless node, so the tooltip describes the focusable
  // element itself, not an unfocusable ancestor of it.
  return (
    <Tooltip {...tooltipProps}>
      <g {...focusProps}>{rendered}</g>
    </Tooltip>
  );
}

interface PanelNodeLayerProps {
  spec: CanvasSpec;
  seriesByQueryIndex: Map<number, TimeSeries>;
  k: number;
  paletteColors: string[];
  /** Series backing generated nodes (data-driven mode), keyed by node id. Takes precedence over queryIndex. */
  seriesByItemId?: Map<string, TimeSeries>;
}

export function PanelNodeLayer({
  spec,
  seriesByQueryIndex,
  k,
  paletteColors,
  seriesByItemId,
}: PanelNodeLayerProps): ReactElement {
  const nodes = useMemo(() => spec.nodes ?? [], [spec.nodes]);
  const variableValues = useAllVariableValues();
  const { connection: fallbackColor, nodeDefaultFill } = useCanvasTheme();
  const [menu, setMenu] = useState<{
    menu: Menu;
    at: { x: number; y: number };
    viaKeyboard: boolean;
  } | null>(null);

  const handleOpenMenu = useCallback(
    (nodeMenu: Menu, at: { x: number; y: number }, viaKeyboard = false): void => {
      const items = nodeMenu.items.map((item) => ({
        ...item,
        url: resolveUrl(item.url, variableValues),
      }));
      setMenu({ menu: { ...nodeMenu, items }, at, viaKeyboard });
    },
    [variableValues],
  );

  const handleCloseMenu = useCallback((): void => setMenu(null), []);

  const rectProps = useMemo(() => ({ strokeWidth: 2 / k }), [k]);

  return (
    <>
      {nodes.map((node) => {
        let labelOverride: string | undefined;
        let fillOverride: string | undefined;

        const series =
          seriesByItemId?.get(node.id) ??
          (node.queryIndex !== undefined ? seriesByQueryIndex.get(node.queryIndex) : undefined);
        if (series && node.label) {
          labelOverride = interpolateLabel(node.label, series, spec.format);
        }
        if (node.colorMode === 'fixed' && node.color) {
          fillOverride = node.color;
        } else if (node.colorMode === 'threshold' && spec.thresholds) {
          const lastTuple = series?.values[series.values.length - 1];
          const lastValue = lastTuple?.[1];
          if (lastValue !== null && lastValue !== undefined) {
            fillOverride = colorFromThresholds(lastValue, spec.thresholds, paletteColors, fallbackColor);
          }
        }
        const href = resolveUrl(node.url, variableValues);
        return (
          <PanelNode
            key={node.id}
            node={node}
            defaultFill={nodeDefaultFill}
            rectProps={rectProps}
            labelOverride={labelOverride}
            fillOverride={fillOverride}
            href={href}
            onOpenMenu={handleOpenMenu}
          />
        );
      })}
      {menu ? (
        <ItemMenu
          title={menu.menu.title}
          items={menu.menu.items}
          anchor={menu.at}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- focuses the menu for keyboard users only
          autoFocus={menu.viaKeyboard}
          onClose={handleCloseMenu}
        />
      ) : null}
    </>
  );
}
