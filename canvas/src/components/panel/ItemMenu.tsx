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
import OpenInNew from 'mdi-material-ui/OpenInNew';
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
          sx={{ backgroundColor: badge.status ? theme.status[badge.status] : undefined }}
        />
      ))}
    </Stack>
  );
}

/**
 * Context menu for a graph item, listing the entries its data supplied. An entry with a `url` is a
 * link; one without is inert, as an entry the panel cannot act on must not look clickable.
 */
export function ItemMenu({ title, items, anchor, onClose }: ItemMenuProps): ReactElement | null {
  if (anchor === null) {
    return null;
  }

  return (
    <Menu
      open
      onClose={onClose}
      anchorReference="anchorPosition"
      anchorPosition={{ top: anchor.y, left: anchor.x }}
      // Opening is a pointer gesture, so nothing is focused until the user presses a key; that
      // keeps the menu out of the way of the mouse while staying keyboard-reachable.
      autoFocus={false}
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
          // A link is a real anchor, so hover preview, middle-click and open-in-new-tab work.
          {...(url === undefined
            ? { disabled: true }
            : { component: 'a', href: url, target: '_blank', rel: 'noopener noreferrer', onClick: onClose })}
          sx={MENU_ITEM_STYLE}
        >
          {url === undefined ? null : <OpenInNew aria-hidden fontSize="small" sx={LINK_ICON_STYLE} />}
          {/* Long labels are cut off with an ellipsis; the native title shows them in full. */}
          <ListItemText primary={label} sx={LABEL_STYLE} slotProps={{ primary: { noWrap: true, title: label } }} />
          {badges?.length ? <BadgeChips badges={badges} /> : null}
        </MuiMenuItem>
      ))}
    </Menu>
  );
}
