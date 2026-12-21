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
thickness: <number> # Optional (> 0); responsive width when omitted
roundCap: <bool> # Optional, defaults to true
```

- `layout: "stack"` renders each time series as an individual ring in a horizontal row.
- `layout: "concentric"` renders all time series as non-overlapping concentric rings inside a single chart (up to 4 center labels are shown; remaining series are available via hover tooltip).
- `startAngle` and `endAngle` can be set (for example `200` and `-20`) to render the ring as an arc; the chart centers automatically around the combined arc and label bounds.
