# TimeSeriesChart Panel Plugin

### How to install

This plugin requires react and react-dom 18 or 19.

Install peer dependencies:

```bash
npm install react@18 react-dom@18 # or react@19 react-dom@19
```

Install the plugin:

```bash
npm install @perses-dev/timeseries-chart-plugin
```

## Dense charts

The panel plots the first 1,000 series across all queries in query order. If the queries return more than
1,000 series, a notice above the chart shows the limit and the total. The notice disappears when a refresh
returns 1,000 series or fewer.

Point markers apply only to the series shown in the chart. With `visual.showPoints: auto` (the default),
markers appear for time ranges up to 15 minutes with at most 70 visible series. Selecting fewer series in
the legend can restore markers for short ranges. Use `visual.showPoints: always` to show markers on all
visible series. This can slow down dense charts and does not change the 1,000-series limit.

Exemplar diamonds remain visible for selected series regardless of the point-marker setting. Legend selection
reuses prepared samples, statistics, and exemplar markers; hovering or pinning exemplar tooltips does not resize
the chart or rebuild its datasets.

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
