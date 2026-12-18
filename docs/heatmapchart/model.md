# HeatMapChart model

```yaml
kind: "HeatMapChart"
spec:
  yAxisFormat: <Format specification> # Optional
  countFormat: <Format specification> # Optional
  showVisualMap: <boolean> # Optional
  min: <number> # Optional, Y axis minimum. Ignored when <= 0 with logBase
  max: <number> # Optional, must be >= min. Y axis maximum. Ignored when <= 0 with logBase
  logBase: <2 | 10> # Optional, logarithmic Y axis
```

## Format specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#format-specification).
