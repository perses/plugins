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

import { Chip, Divider, ListItemText, ListSubheader, Menu, MenuItem as MuiMenuItem, Stack } from '@mui/material';
import LinkVariant from 'mdi-material-ui/LinkVariant';
import type { ReactElement } from 'react';

import { useCanvasTheme } from '../../hooks/useCanvasTheme';
import type { Badge, MenuItem } from '../../model';

const MENU_ITEM_STYLE = { maxWidth: 420 } as const;
// A disabled entry has pointer-events: none, which would also stop the label's title from showing.
const LABEL_STYLE = { pointerEvents: 'auto' } as const;

// Titles are cut off like labels; the header must not scroll away or look like an entry.
const TITLE_STYLE = {
  maxWidth: 420,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  lineHeight: 2.5,
} as const;

const LINK_ICON_STYLE = { mr: 1, opacity: 0.6 } as const;

export interface ItemMenuProps {
  /** Header shown above the entries. */
  title?: string;
  items: MenuItem[];
  /** Where to open, in client coordinates. `null` keeps the menu closed. */
  anchor: { x: number; y: number } | null;
  onClose: () => void;
  /** Focus the menu on open. Set when opened from the keyboard; a pointer-opened menu is left unfocused. */
  autoFocus?: boolean;
}

function BadgeChips({ badges }: { badges: Badge[] }): ReactElement {
  const theme = useCanvasTheme();
  return (
    <Stack direction="row" spacing={0.5}>
      {badges.map((badge) => (
        <Chip
          key={`${badge.status ?? 'none'}:${badge.text}`}
          label={badge.text}
          size="small"
          sx={
            badge.status
              ? {
                  backgroundColor: theme.status[badge.status],
                  color: theme.contrastText(theme.status[badge.status]),
                }
              : undefined
          }
        />
      ))}
    </Stack>
  );
}

/**
 * Context menu for a graph item, listing the entries its data supplied. An entry with a `url` is a
 * link; one without is inert, as an entry the panel cannot act on must not look clickable.
 */
export function ItemMenu({ title, items, anchor, onClose, autoFocus = false }: ItemMenuProps): ReactElement | null {
  if (anchor === null) {
    return null;
  }

  return (
    <Menu
      open
      onClose={onClose}
      anchorReference="anchorPosition"
      anchorPosition={{ top: anchor.y, left: anchor.x }}
      // A pointer-opened menu takes no focus until the user presses a key, keeping it out of the
      // way of the mouse; a keyboard-opened one must take focus or the keyboard user is stranded.
      // oxlint-disable-next-line jsx-a11y/no-autofocus -- focuses the menu for keyboard users only
      autoFocus={autoFocus}
      slotProps={{ list: { dense: true } }}
    >
      {title ? (
        <ListSubheader key="title" component="div" sx={TITLE_STYLE}>
          {title}
        </ListSubheader>
      ) : null}
      {title ? <Divider key="title-divider" component="li" /> : null}
      {items.map(({ label, badges, url }, index) => (
        <MuiMenuItem
          key={index}
          // A link is a real anchor with no target: it opens in this tab, and the user can choose a new
          // one (middle-click, Ctrl/Cmd-click, context menu), as well as hover preview.
          {...(url === undefined ? { disabled: true } : { component: 'a', href: url, onClick: onClose })}
          sx={MENU_ITEM_STYLE}
        >
          {url === undefined ? null : <LinkVariant aria-hidden fontSize="small" sx={LINK_ICON_STYLE} />}
          {/* Long labels are cut off with an ellipsis; the native title shows them in full. */}
          <ListItemText primary={label} sx={LABEL_STYLE} slotProps={{ primary: { noWrap: true, title: label } }} />
          {badges?.length ? <BadgeChips badges={badges} /> : null}
        </MuiMenuItem>
      ))}
    </Menu>
  );
}
