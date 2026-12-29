# Canvas Panel Plugin

The canvas panel draws free-form diagrams: nodes connected by edges, over optional background shapes
and images. Nodes and edges can be colored by query-bound thresholds, labeled with metric values,
and (for edges) scaled in thickness by value. It is a general-purpose diagramming panel —
weathermap-style network diagrams are one common use case.

Graphs can also carry presentation reported by the data itself — a severity status, badges (such as
counts), tooltips and a per-item context menu — and be laid out automatically as a directed
top-down or left-to-right graph.

For user-facing documentation — the data model and a runnable example — see the
[Canvas docs](../docs/canvas/README.md).

The panel has two modes, selected at the top of the panel's **Settings** editor:

- **Manual** — draw the graph by hand: place nodes, connect them with edges, and add background
  shapes or images. Each node/edge can bind to a query to drive its color and label.
- **Generated** — generate the graph live from query results. Use this for dynamic topologies
  (for example, frequently changing service or host relationships) where drawing by hand is not
  feasible.

### Data-driven mode

In **Generated** mode the panel derives nodes and edges from your queries on every refresh and
lays them out automatically — no manual positioning. Layout is **Force** by default; switch it to
**Top down** or **Left to right** under **Settings → Layout** for directed graphs (dependency,
ownership, correlation), where ranks follow the edges. The same setting also applies to **Manual** graphs, which otherwise keep the positions you
gave their nodes; choosing a layout there replaces those positions. Graph structure is inferred from the labels on
the returned time series, and each series' **last value** drives color (via the panel thresholds),
label interpolation, and edge thickness.

Configuration:

- **Node query** — the query whose series define the nodes.
- **Node id label** — the series label that identifies a node (e.g. `instance`). One node is created
  per distinct label value.
- **Node label template** — optional caption, using `{{label_name}}` / `{{value}}` placeholders.
  Defaults to the node id label.
- **Edge query** — the query whose series define the edges (leave as *None* for a nodes-only graph).
- **Edge source label** / **Edge target label** — series labels whose values name the edge's source
  and target nodes. Edges whose endpoints are not among the generated nodes are dropped.
- **Edge label template** — optional edge caption (e.g. `{{value}}`).
- **Bidirectional edges** — render edges with arrows in both directions.

Node colors come from the **Node color** thresholds configured for the panel, and **Node size**
thresholds can scale a node's size by its value (relative to the configurable default node size).
Edges use the **Edge color** thresholds when set and otherwise fall back to the node thresholds, so
edges can carry their own color scheme independent of the nodes. When edges use their own color
scheme, the legend shows a separate **Edges** key alongside the **Nodes** key. Edge thickness is set
per breakpoint under **Edge thickness**, which shares the same thresholds as the edge color (the edge
thresholds when set, otherwise the node thresholds). Layout is deterministic: a given topology
always settles to the same positions, so nodes stay put as their metric values change — they only
move when nodes or edges are added or removed.

### How to install

This plugin requires react and react-dom 18 or 19.

Install peer dependencies:

```bash
npm install react@18 react-dom@18 # or react@19 react-dom@19
```

Install the plugin:

```bash
npm install @perses-dev/canvas-plugin
```

The Perses UI packages your plugin depends on are now maintained in the [`perses/shared`](https://github.com/perses/shared) repository. If you need to develop against local copies of those packages, follow the linking instructions in that repo.

## Development

### Setup

Install dependencies:

```bash
npm install
```

### Get Started

Start the dev server:

```bash
npm run dev
```

Build the plugin for distribution:

```bash
npm run build
```
