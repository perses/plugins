# TimeSeriesTable model

```yaml
kind: "TimeSeriesTable"
spec:
  format: <Format specification> # Optional
  selection: <Selection specification> # Optional
  actions: <Actions specification> # Optional
```

## Format specification

Format of the values of the series. When not set, the values are displayed as returned by the query. The native histograms
are not formatted.

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#format-specification).

## Selection specification

When enabled, rows can be selected with checkboxes. The selected rows are used by the actions.

```yaml
enabled: <boolean> # Optional
```

## Actions specification

The actions have the same model as the [TracingGanttChart actions](../tracingganttchart/model.md#actions-specification).
