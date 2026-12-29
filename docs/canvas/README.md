# Canvas

The Canvas plugin draws free-form diagrams in Perses dashboards: nodes connected by edges, over
optional background shapes and images. Nodes and edges can be colored by query-bound thresholds,
labeled with live metric values, and (for edges) scaled in thickness by value. This makes it a
general-purpose diagramming panel — architecture and topology maps, flow and dependency diagrams,
annotated floor plans, and weathermap-style network/traffic views are all common use cases.

![Canvas example](./canvas.png)

The panel has two modes, selected in the panel's **Settings** editor under **Items**:

- **Manual** — draw the graph by hand: place nodes, connect them with edges, and add background
  shapes or images. Each node and edge can bind to a query to drive its color, size/thickness, and
  label. Nodes keep the positions you give them, unless you choose a layout to place them
  automatically.
- **Generated** — generate the graph live from query results and lay it out automatically, with a
  **Force**, **Top down** or **Left to right** layout. Use this for dynamic topologies (for example,
  frequently changing service or host relationships) where drawing by hand is not feasible.

Nodes and edges can also carry presentation reported by the data itself: a severity status,
badges, tooltips, and a per-item context menu. See
[Data model](./model.md).

See also technical docs related to this plugin:

- [Data model](./model.md)
