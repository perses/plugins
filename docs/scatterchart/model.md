# ScatterChart model

```yaml
kind: "ScatterChart"
spec:
  # range of the circles diameter (1rst is min, 2nd is max)
  sizeRange: [<number>, <number>] # Optional
  # Page of the Perses app opened when a point is clicked, e.g. /explore?.... Besides the dashboard variables, it
  # supports ${datasourceName} and ${traceId}.
  # The panel navigates within the Perses app: the link must be a path of the app, an external URL isn't opened.
  # The schema rejects a URL using any scheme other than http, https, mailto, tel, sms, slack, msteams, vscode,
  # vscode-insiders, zoommtg (e.g. javascript:).
  link: <string> # Optional
```
