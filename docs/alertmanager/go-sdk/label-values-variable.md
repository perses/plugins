# Alertmanager Label Values Variable Go SDK

## Constructor

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

var options []labelvalues.Option
labelvalues.AlertManagerLabelValues("severity", options...)
```

Provide the target `labelName` and an optional list of options.

## Default options

- [LabelName()](#labelname): set to the label name provided in the constructor.

## Available options

#### LabelName

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

labelvalues.LabelName("severity")
```

Define the alert label name whose unique values populate the variable.

#### Datasource

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

labelvalues.Datasource("MyAlertmanagerDatasource")
```

Define the Alertmanager datasource used to fetch alerts.

#### Filters

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

labelvalues.Filters(`region=~"$region"`, `severity="critical"`)
```

Define the label matchers used to filter alerts before extracting label values.

#### AddFilter

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

labelvalues.AddFilter(`team="platform"`)
```

Append a single label matcher to the filters list.

#### Active

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

labelvalues.Active(true)
```

Define whether to include active alerts.

#### Silenced

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

labelvalues.Silenced(false)
```

Define whether to include silenced alerts.

#### Inhibited

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

labelvalues.Inhibited(false)
```

Define whether to include inhibited alerts.

#### Unprocessed

```golang
import labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"

labelvalues.Unprocessed(false)
```

Define whether to include unprocessed alerts.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	listvariable "github.com/perses/perses/go-sdk/variable/list-variable"
	labelvalues "github.com/perses/plugins/alertmanager/sdk/go/variable/label-values"
)

func main() {
	dashboard.New("alerts-overview",
		dashboard.AddVariable("region",
			listvariable.List(
				labelvalues.AlertManagerLabelValues("region",
					labelvalues.Datasource("alertmanager-production"),
				),
				listvariable.AllowAllValue(true),
			),
		),
		dashboard.AddVariable("service",
			listvariable.List(
				labelvalues.AlertManagerLabelValues("service",
					labelvalues.Datasource("alertmanager-production"),
					labelvalues.Filters(`region=~"$region"`),
					labelvalues.Active(true),
					labelvalues.Silenced(false),
				),
				listvariable.AllowAllValue(true),
			),
		),
	)
}
```
