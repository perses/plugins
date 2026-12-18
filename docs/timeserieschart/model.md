# TimeSeriesChart model

```yaml
kind: "TimeSeriesChart"
spec:
  legend: <Legend-with-values specification> # Optional
  tooltip: <Tooltip specification> # Optional
  yAxis: <YAxis specification> # Optional
  thresholds: <Thresholds specification> # Optional
  visual: <Visual specification> # Optional
  querySettings:
  - <Query Settings specification> # Optional
```

## Legend-with-values specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#legend-with-values-specification).

### Calculation specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#calculation-specification).

## Tooltip specification

```yaml
enablePinning: <boolean | default = false> # Optional
```

## YAxis specification

```yaml
show: <boolean> # Optional
label: <string> # Optional
format: <Format specification> # Optional
min: <int> # Optional
max: <int> # Optional
logBase: <enum = 2 | 10> # Optional
# Symmetric bounds around zero on a linear axis. Ignored when min, max, or logBase is set.
axisCenteredZero: <boolean> # Optional
```

### Format specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#format-specification).

## Thresholds specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#thresholds-specification).

## Visual specification

```yaml
display: <enum = "line" | "bar"> # Optional
# Must be between 0.25 and 3
lineWidth: <int> # Optional
# Must be between 0 and 1
areaOpacity: <int> # Optional
showPoints: <enum = "auto" | "always"> # Optional
palette: <Palette specification> # Optional
# Must be between 0 and 6
pointRadius: <number> # Optional
stack: <enum = "all" | "percent"> # Optional
connectNulls: <boolean | default = false> # Optional
```

### Palette specification

```yaml
mode: <enum = "auto" | "categorical">
# Only allowed when mode is "categorical". If omitted, the theme's default palette is used.
name: <enum = "category10" | "tableau10" | "set1" | "set2" | "set3" | "dark2"> # Optional
```

## Query Settings specification

```yaml
# queryIndex is an unsigned integer that should match an existing index in the panel's `queries` array
queryIndex: <number>
# colorMode represents the coloring strategy to use
# - "fixed":        for any serie returned by the query, apply the colorValue defined
# - "fixed-single": if only one serie returned by the query, apply the colorValue defined, otherwise do nothing
# - "series":       apply per-series colors defined in seriesColors; unmatched series fall back to the palette
colorMode: <enum = "fixed" | "fixed-single" | "series">
# colorValue is a hexadecimal color code; used by "fixed" and "fixed-single" modes
colorValue: <string> # Optional
# seriesColors assigns colors to individual series; used only when colorMode is "series".
seriesColors: # Optional
  - regex: <string> # JavaScript regular expression matched against the series display name
    color: <string> # hexadecimal color code
# lineStyle overrides the panel-level line style for this query's series
lineStyle: <enum = "solid" | "dashed" | "dotted"> # Optional
# areaOpacity overrides the panel-level area opacity for this query's series (between 0 and 1)
areaOpacity: <number> # Optional
# format overrides the panel-level Y-axis format for this query's series, creating a secondary Y axis when the unit differs
format: <Format specification> # Optional
# negativeY renders the query's series below the X axis. Values are negated for display only;
# legend calculations and CSV export keep the original (positive) values.
negativeY: <boolean> # Optional
```

### Series color matching

Per-series colors use the shared regex-only color override editor. The first matching
pattern wins; empty and invalid patterns are skipped, and unmatched series use the
selected palette. Use anchors such as `^p99$` to match an exact display name.

The previous `{ matcher, colorValue }` entries (exact names, RE2 expressions, and label
matchers) are no longer supported. Replace them with `{ regex, color }` entries.
Patterns now use JavaScript regular expression syntax rather than RE2.

### Negative Y edge cases & compatibility

- **Stacking (`visual.stack: "all"`)**: supported. Positive-Y series stack upward from zero, negative-Y series stack downward.
- **Bar charts (`visual.display: "bar"`)**: supported. Bars render below the X axis.
- **Percent thresholds (`thresholds.mode: "percent"`)**: computed against the magnitude of the data, so percent thresholds keep working with negated series.
- **Multi-Y axis (per-query `format`)**: each axis auto-fits independently; the secondary axis renders negatives below zero when applicable.
- **CSV export**: exports the original positive values from the query results.
- **Legend calculations (min / max / mean / …)**: computed from the original positive values.
- **Log axis (`yAxis.logBase`)**: not compatible. Logarithmic scales do not support non-positive values; flipped points are dropped from the rendering.
