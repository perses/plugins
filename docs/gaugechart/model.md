# GaugeChart model

```yaml
kind: "GaugeChart"
spec:
  calculation: <Calculation specification>
  format: <Format specification> # Optional
  thresholds: <Thresholds specification> # Optional
  max: <int> # Optional
  legend: <Legend specification> # Optional
  mode: "classic" | "ring" # Optional, defaults to "classic"
  ring: <Ring specification> # Optional
```

## Calculation specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#calculation-specification).

If a calculated value is NaN, that gauge displays "Invalid numeric value". Other gauges in the panel continue to render.

## Format specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#format-specification).

## Thresholds specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#thresholds-specification).

## Legend specification

```yaml
show: <bool> # Optional, defaults to true
```

## Ring specification

Used when `mode` is `"ring"`:

```yaml
layout: "stack" | "concentric" # Optional, defaults to "stack"
showThresholds: <bool> # Optional, defaults to false
startAngle: <number> # Optional, defaults to 90
endAngle: <number> # Optional, defaults to -270
thickness: <number> # Optional (> 0), width of each ring in pixels; responsive when omitted, scaled to 8–17px in concentric mode
roundCap: <bool> # Optional, defaults to true
```

- `layout: "stack"` renders each time series as an individual ring in a horizontal row. The value and series name fit inside each ring. If space is tight, the name is truncated or hidden first; the value is hidden only if it cannot fit on its own.
- `layout: "concentric"` renders all time series as non-overlapping concentric rings inside a single chart. Up to four series show values and, when enabled, names in the center. Smaller panels and thicker rings can leave room for fewer labels or none. Hiding center labels does not remove any rings or change their hover tooltips.
- `startAngle` and `endAngle` can be set (for example `200` and `-20`) to render the ring as an arc; the chart centers automatically around the combined arc and label bounds. They must differ, otherwise the arc would be empty: the schema rejects two explicitly equal angles, and the editor and the panel also compare an unset angle with its default: the editor shows an error and the panel falls back to the default angles.
- `thickness` is the width of **each** ring, in pixels, in both layouts. An explicit value overrides the default in either layout. When omitted, stack rings use the panel-responsive width directly. Concentric rings use 35% of that responsive width, rounded and clamped to 8–17px per ring to leave space for the center labels. In the `concentric` layout the rings are drawn next to each other, so the whole band is `thickness` times the number of series, and it is capped at 45% of the chart radius to leave room for the center labels (the rings get thinner when the cap is reached).
