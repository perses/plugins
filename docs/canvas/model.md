# Canvas model

```yaml
kind: "Canvas"
spec:
  legend: <Legend specification> # Optional
  thresholds: <Thresholds specification> # Optional
  # Color scheme for edges. Falls back to `thresholds` when unset.
  edgeThresholds: <Thresholds specification> # Optional
  format: <Format specification> # Optional
  # Base width/height (px) for generated nodes, scaled by `nodeThresholdSizes`. Must be > 0.
  nodeDefaultSize: <number | default = 48> # Optional
  nodeThresholdSizes:
  - <Node Threshold Step specification> # Optional
  # Default edge thickness (px) when not threshold-driven. Must be > 0.
  edgeDefaultStrokeWidth: <number | default = 2> # Optional
  edgeThresholdWidths:
  - <Edge Threshold Step specification> # Optional
  # Per-query fixed color overrides. Accepted by the schema but not used when rendering.
  querySettings:
  - <Query Settings specification> # Optional
  backgrounds:
  - <Background specification> # Optional
  nodes:
  - <Node specification> # Optional
  edges:
  - <Edge specification> # Optional
  graphGeneration: <Graph Generation specification> # Optional
  # Automatic layout. When omitted, generated graphs use "force" and manual graphs keep their
  # authored positions.
  layout: <Graph Layout specification> # Optional
```

A node or edge bound to a query is colored, sized, and labeled from the **last value** of its series:
threshold color from `thresholds` (nodes) or `edgeThresholds` (edges), size from `nodeThresholdSizes`,
thickness from `edgeThresholdWidths`. Labels interpolate `{{<label_name>}}` (a series label) and
`{{value}}` (the formatted last value); an unknown placeholder resolves to an empty string. Setting
`graphGeneration.enabled` builds the graph from query results instead of the manual `nodes`/`edges`.

Several edges between the same pair of nodes are drawn on top of each other. An edge whose source and
target are the same node is not drawn.

Nodes can also carry presentation the data itself reports — `status`, `badges`,
`tooltip` and a context `menu` — which is independent of the threshold
pipeline above.

## Legend specification

```yaml
position: <enum = "bottom" | "right"> # Required
```

## Thresholds specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#thresholds-specification).

## Format specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#format-specification).

## Node specification

```yaml
id: <string> # Required
position:
  x: <number> # Required
  y: <number> # Required
width: <number> # Required. Must be > 0
height: <number> # Required. Must be > 0
kind: <enum = "rectangle" | "icon" | "text"> # Required
# Caption. Supports {{label}} / {{value}} templates when the node binds to a query.
label: <string> # Optional
labelPosition: <enum = "above" | "below" | "left" | "right" | "center"> # Optional
labelPadding: <number> # Optional. Must be >= 0
icon: <string> # Optional. Icon name, used when kind is "icon"
# Link opened in a new tab when the node is clicked. It supports the dashboard variables.
# It must be a relative URL or use one of the following schemes: http, https, mailto, tel, sms, slack, msteams, vscode,
# vscode-insiders, zoommtg. Any other scheme (e.g. javascript: or ssh:) is rejected.
# When the URL contains variables, the URL obtained after the interpolation must follow the same rule, otherwise the
# node doesn't open it.
url: <string> # Optional
background: <string> # Optional. Hex color
# Image URL. Must use https:// or be a data URI (data:image/png, jpeg, gif, webp, or avif).
backgroundImage: <string> # Optional. Image URL
# Index of the query whose last value drives this node's threshold color, {{value}} label, and size.
queryIndex: <number> # Optional. Must be >= 0
# "threshold" colors the node from `thresholds`; "fixed" uses `color`.
colorMode: <enum = "threshold" | "fixed"> # Optional
color: <string> # Optional. Hex color, used when colorMode is "fixed"
# "threshold" scales the node's base size by the `nodeThresholdSizes` steps.
sizeMode: <enum = "fixed" | "threshold" | default = "fixed"> # Optional
# Severity reported by the data. info, warning and error add a badge on the node's top-left corner
# with a glyph (ℹ, ⚠, ✖) in the status color; ok adds none. The warning triangle is drawn on its
# own, without the circle the other glyphs sit in.
status: <enum = "ok" | "info" | "warning" | "error"> # Optional
badges:
- <Badge specification> # Optional. Drawn in a row on the node's bottom-right corner
tooltip: <string> # Optional. Plain text shown on hover and keyboard focus
menu: <Menu specification> # Optional. Context menu, opened by right click
# Source-specific data carried for the embedding application. Never rendered; opaque to the panel
# (a planned link-resolver extension point will turn it into links — see "Links" below).
attributes: <map[string]any> # Optional
```

## Badge specification

```yaml
text: <string> # Required. Short caption, e.g. a count
status: <enum = "ok" | "info" | "warning" | "error"> # Optional. Colors the badge
```

## Menu specification

```yaml
title: <string> # Optional. Header shown above the entries, e.g. the item's name
items:
- <Menu Item specification> # Required. A menu with no items does not open
```

## Menu Item specification

```yaml
label: <string> # Required. Long labels are truncated, with the full text in a tooltip
badges:
- <Badge specification> # Optional
# Link followed when the entry is clicked, in the same tab unless the user opens it in a new one (for
# example with a middle-click); shown with a link icon. It supports the dashboard variables and
# follows the same URL rule as a node's `url`: relative URL or an allowed scheme (see the Node
# specification), and the interpolated result is checked again before opening.
url: <string> # Optional
# Source-specific data carried for the embedding application; see "Links" below.
attributes: <map[string]any> # Optional
```

An entry with a `url` is a link; one without is shown disabled. Links resolved from `attributes` are a
planned follow-up (see "Links" below).

## Links

Navigation today comes from authored configuration: a node's `url` (opened on click) and a menu
entry's `url`. Dashboard variables are interpolated into both (`$name`, `${name}`, `${name:format}`),
and the result is rejected unless it uses a safe scheme, however the scheme was supplied. The
`attributes` maps on nodes, edges and menu items are different: they are source-specific data carried
through for the **embedding application** — the host that renders the Perses dashboard — and the
panel never interprets them. A planned link-resolver extension point will let a host turn `attributes` into
real links (rendered as ordinary `<a>` elements, so hover preview, middle-click and
open-in-new-tab all work); until it lands, `attributes` are inert and only authored `url`s
navigate. In a standalone Perses server there is no embedding application, so even after it
lands, data-driven navigation appears only when one is present.

## Edge specification

```yaml
id: <string> # Required
name: <string> # Optional
source: <string> # Required. id of the source node
target: <string> # Optional. id of the target node; omit when the edge ends at freeEndpoint
sourceAnchor: <enum = "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se"> # Optional
targetAnchor: <enum = "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se"> # Optional
# Fixed endpoint when the edge has no target node.
freeEndpoint:
  x: <number> # Required
  y: <number> # Required
bidirectional: <boolean | default = false> # Optional
# "threshold" sets thickness from `edgeThresholdWidths`; otherwise `strokeWidth` is used.
thicknessMode: <enum = "fixed" | "threshold" | default = "fixed"> # Optional
strokeWidth: <number> # Optional. Must be > 0. Defaults to `edgeDefaultStrokeWidth`
# Query whose last value drives the edge color/thickness and the sourceLabelTemplate.
sourceQueryIndex: <number> # Optional. Must be >= 0
# Query backing the targetLabelTemplate (e.g. a reverse-direction metric).
targetQueryIndex: <number> # Optional. Must be >= 0
# Static caption from the data, shown instead of the interpolated sourceLabelTemplate.
label: <string> # Optional
tooltip: <string> # Optional. Plain text shown on hover and keyboard focus
# Source-specific data carried for the embedding application; see "Links" below.
attributes: <map[string]any> # Optional
# Captions near each end. Support {{label}} / {{value}} templates.
sourceLabelTemplate: <string> # Optional
targetLabelTemplate: <string> # Optional
```

## Query Settings specification

```yaml
queryIndex: <number> # Required. Must be >= 0
colorMode: <enum = "fixed" | "fixed-single"> # Required
colorValue: <string> # Required. Hex color
```

## Background specification

```yaml
id: <string> # Required
name: <string> # Optional
position:
  x: <number> # Required
  y: <number> # Required
width: <number> # Required. Must be > 0
height: <number> # Required. Must be > 0
color: <string> # Optional. Hex color
opacity: <number> # Optional. Between 0 and 1
# Image URL. Must use https:// or be a data URI (data:image/png, jpeg, gif, webp, or avif).
image: <string> # Optional. Image URL
imageFit: <enum = "cover" | "contain" | "stretch" | default = "cover"> # Optional
# When true, the background is anchored to the viewport and does not pan/zoom with the graph.
global: <boolean | default = false> # Optional
```

## Node Threshold Step specification

```yaml
# The last step whose value is <= the node's bound value applies.
value: <number> # Required
scale: <number> # Required. Must be > 0. Multiplier applied to the node's base size
```

## Edge Threshold Step specification

```yaml
# The last step whose value is <= the edge's bound value applies.
value: <number> # Required
strokeWidth: <number> # Required. Must be > 0. Edge thickness (px) for this step
```

## Graph Generation specification

```yaml
enabled: <boolean | default = false> # Optional. When false, the manual nodes/edges are used
# Index of the query whose series define the nodes; one node per distinct nodeIdLabel value.
nodeQueryIndex: <number> # Required. Must be >= 0
nodeIdLabel: <string> # Required. Series label that identifies a node (e.g. "instance")
# Node caption template. Defaults to the value of nodeIdLabel.
nodeLabelTemplate: <string> # Optional
# Index of the query whose series define the edges. Omit for a nodes-only graph.
edgeQueryIndex: <number> # Optional. Must be >= 0
edgeSourceLabel: <string> # Optional. Series label naming the edge's source node
# Series label naming the edge's target node; edges to unknown nodes are dropped.
edgeTargetLabel: <string> # Optional
edgeLabelTemplate: <string> # Optional. Edge caption template
bidirectional: <boolean | default = false> # Optional. Render generated edges in both directions
```

## Graph Layout specification

```yaml
# "force" is a deterministic force simulation. "top-down" and "left-right" rank nodes along the
# flow of the edges, with ranks running in that direction.
kind: <enum = "force" | "top-down" | "left-right"> # Required
```

When `layout` is omitted, the default depends on the kind of graph: a generated graph uses `force`,
because its nodes have no positions, and a manual graph keeps the `position` of each node. Setting
`layout` positions the nodes automatically for either kind of graph. For a manual graph the layout
replaces the authored positions, which stay in the spec but are not used, and the result is centered
in the panel.

A viewer can also change the layout from the panel's layout button, without editing the dashboard.
The menu offers **Force**, **Top down** and **Left to right**, and checks the layout in effect. A
manual graph with no `layout` also offers **Preset**, its own `position`s, which is checked at first.
The choice lasts until the page is reloaded, like zoom and pan, and is never saved to the dashboard.
To return to the dashboard's layout, choose it again.

Every layout is deterministic: the same topology settles to the same positions, so nodes move only
when nodes or edges are added or removed. Pick `top-down` or `left-right` for directed graphs —
dependency, ownership or correlation data — where the direction of the edges is the point; keep
`force` for peer-to-peer topologies.

## Examples

### Manual graph

Nodes and edges are authored by hand and positioned explicitly. Each node binds to a query via
`queryIndex` and is colored by `thresholds`; each edge binds via `sourceQueryIndex` and thickens with
its value (`thicknessMode: threshold`). Edge end labels use the `{{value}}` template.

```yaml
kind: Canvas
spec:
  format:
    unit: bytes
    shortValues: true
  legend:
    position: bottom
  thresholds:
    defaultColor: "#4caf50"
    steps:
      - { value: 400000000, color: "#f9a825" }
      - { value: 500000000, color: "#d32f2f" }
  edgeDefaultStrokeWidth: 2
  edgeThresholdWidths:
    - { value: 50000000, strokeWidth: 2 }
    - { value: 200000000, strokeWidth: 4 }
    - { value: 500000000, strokeWidth: 7 }
  nodes:
    - id: core
      kind: icon
      icon: ServerNetwork
      label: Core Switch
      labelPosition: above
      position: { x: 220, y: 300 }
      width: 64
      height: 64
      colorMode: threshold
      queryIndex: 0
    - id: agg1
      kind: icon
      icon: Router
      label: Aggregation 1
      labelPosition: above
      position: { x: 490, y: 190 }
      width: 48
      height: 48
      colorMode: threshold
      queryIndex: 0
    - id: leaf1
      kind: icon
      icon: Server
      label: Leaf 1
      labelPosition: right
      position: { x: 760, y: 190 }
      width: 52
      height: 52
      colorMode: threshold
      queryIndex: 1
  edges:
    - id: e-core-agg1
      name: Core <-> Aggregation 1
      source: core
      sourceAnchor: ne
      target: agg1
      targetAnchor: w
      bidirectional: true
      thicknessMode: threshold
      sourceQueryIndex: 0
      sourceLabelTemplate: "{{value}}"
      targetLabelTemplate: "{{value}}"
    - id: e-agg1-leaf1
      name: Aggregation 1 -> Leaf 1
      source: agg1
      sourceAnchor: e
      target: leaf1
      targetAnchor: w
      thicknessMode: threshold
      sourceQueryIndex: 1
      sourceLabelTemplate: "{{value}}"
queries:
  - kind: TimeSeriesQuery
    spec:
      plugin:
        kind: PrometheusTimeSeriesQuery
        spec:
          query: process_resident_memory_bytes
  - kind: TimeSeriesQuery
    spec:
      plugin:
        kind: PrometheusTimeSeriesQuery
        spec:
          query: go_memstats_heap_inuse_bytes
```

### Generated graph

Nodes and edges are derived from query results instead of being authored by hand: nodes come from the
first query (keyed on the `instance` label) and edges from the second (keyed on `source`/`target`
labels). Nodes are colored and sized by their value, edges get their own color scheme and thicken
with traffic, and captions use `{{label}}` / `{{value}}` templates.

```yaml
kind: Canvas
spec:
  format:
    unit: decimal
  legend:
    position: bottom
  thresholds:
    steps:
      - { value: 0.5, color: "#f9a825" }
      - { value: 0.8, color: "#d32f2f" }
  edgeThresholds:
    defaultColor: "#90caf9"
    steps:
      - { value: 0.5, color: "#5c6bc0" }
      - { value: 0.8, color: "#6a1b9a" }
  edgeThresholdWidths:
    - { value: 0.5, strokeWidth: 4 }
    - { value: 0.8, strokeWidth: 8 }
  nodeThresholdSizes:
    - { value: 0.5, scale: 1.3 }
    - { value: 0.8, scale: 1.7 }
  nodeDefaultSize: 44
  graphGeneration:
    enabled: true
    nodeQueryIndex: 0
    nodeIdLabel: instance
    nodeLabelTemplate: "{{name}} · {{value}}"
    edgeQueryIndex: 1
    edgeSourceLabel: source
    edgeTargetLabel: target
    edgeLabelTemplate: "{{value}}"
```

### Data-reported decorations and a layered layout

Presentation reported by the data itself — severity, counts, tooltips and per-item menus — over a
directed graph laid out top-down. None of it uses the query-bound threshold pipeline. A node with no
`menu` (here `ReplicaSet`) opens nothing; its `tooltip` explains why. Several relations between the
same pair of nodes are merged by the source into one edge, whose `label` and `tooltip` list them.

```yaml
kind: Canvas
spec:
  layout:
    kind: top-down
  nodes:
    - id: Deployment
      kind: icon
      icon: Server
      width: 48
      height: 48
      position: { x: 0, y: 0 }
      label: Deployment
      badges:
        - text: start
        - text: "1"
      menu:
        title: Deployment
        items:
          - id: all
            label: All deployments
            badges:
              - text: "1"
    - id: ReplicaSet
      kind: icon
      icon: Server
      width: 48
      height: 48
      position: { x: 0, y: 0 }
      label: ReplicaSet
      tooltip: Not available for this selection
    - id: Pod
      kind: icon
      icon: Server
      width: 48
      height: 48
      position: { x: 0, y: 0 }
      label: Pod
      status: warning
      tooltip: 17 results, 2 warning
      badges:
        - text: 2/17
          status: warning
      menu:
        title: Pod
        items:
          - id: in-namespace
            label: Pods in namespace
            badges:
              - text: "17"
    - id: Alert
      kind: icon
      icon: Server
      width: 48
      height: 48
      position: { x: 0, y: 0 }
      label: Alert
      status: error
      badges:
        - text: "4"
          status: error
        - text: goal
  edges:
    - { id: e1, source: Deployment, target: ReplicaSet, label: owns }
    - { id: e2, source: ReplicaSet, target: Pod, label: owns }
    - { id: e3, source: Pod, target: Alert, label: alerts on, tooltip: "alerts on, silenced by" }
```
