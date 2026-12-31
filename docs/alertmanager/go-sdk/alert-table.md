# Alert Table Go SDK

## Constructor

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

var options []amPanel.Option
amPanel.AlertTable(options...)
```

Need a list of options.

## Default options

- None

## Available options

#### Default group by

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.DefaultGroupBy("alertname", "namespace")
```

Define the labels used to group the alerts when the panel loads.

#### Columns

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.Columns(
	amPanel.ColumnDefinition{Name: "severity", Sort: amPanel.AscSort, SortMode: amPanel.SeveritySort},
	amPanel.ColumnDefinition{Name: "namespace", Header: "Namespace"},
)
```

Define the label columns of the table.

#### Deduplication

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.Deduplication(amPanel.DeduplicationConfig{
	Mode:   amPanel.DeduplicationLabels,
	Labels: []string{"alertname", "instance"},
})
```

Define how the alerts returned by several queries are deduplicated.

#### Allowed actions

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.AllowedActions(amPanel.SilenceAction, amPanel.RunbookAction, amPanel.SourceAction)
```

Define the actions available on each alert. Pass no arguments (`amPanel.AllowedActions()`) to disable all built-in actions.

#### Runbook annotation key

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.RunbookAnnotationKey("runbook")
```

Define the annotation holding the runbook URL of an alert.

#### Label color mappings

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.LabelColorMappings(
	amPanel.LabelColorMapping{
		LabelKey: "severity",
		Mode:     amPanel.SeverityColorMode,
		Overrides: []amPanel.LabelColorOverride{
			{Value: "page", IsRegex: false, Color: "#d32f2f"},
		},
	},
)
```

Define how the values of labels are colored.

#### Show labels

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.ShowLabels(false)
```

Show or hide the `Labels` column in the table. All labels remain visible in the expanded alert details.

#### Visible labels

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.VisibleLabels("cluster", "region")
```

Define the label keys to show in the `Labels` column, in the given order. All labels are shown by default. Hidden labels
are still omitted.

#### Hidden labels

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

amPanel.HiddenLabels("prometheus", "replica")
```

Define label keys to omit from the `Labels` column.

#### Links

```golang
import amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"

openNewTab := true
amPanel.Links(
	amPanel.AlertLink{
		Name:       "Service Logs",
		URL:        "https://logs.example.com/?service=${labels.service}",
		OpenNewTab: &openNewTab,
	},
)
```

Define custom per-alert links rendered in each alert row's links menu and expanded alert details.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	"github.com/perses/perses/go-sdk/panel"
	panelgroup "github.com/perses/perses/go-sdk/panel-group"
	amPanel "github.com/perses/plugins/alertmanager/sdk/go/panel"
	"github.com/perses/plugins/alertmanager/sdk/go/query/alerts"
)

func main() {
	dashboard.New("alertmanager-dashboard",
		dashboard.AddPanelGroup("Alerts",
			panelgroup.AddPanel("Alerts by namespace",
				amPanel.AlertTable(
					amPanel.DefaultGroupBy("namespace"),
					amPanel.AllowedActions(amPanel.SilenceAction),
				),
				panel.AddQuery(
					alerts.AlertsQuery(),
				),
			),
		),
	)
}
```
