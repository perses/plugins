# TimeSeriesTable Go SDK

## Constructor

```golang
package main

import timeseriestable "github.com/perses/plugins/timeseriestable/sdk/go"

var options []timeseriestable.Option
timeseriestable.Chart(options...)
```

Need a list of options.

## Default options

- None

## Available options

### Format

```golang
package main

import (
	"github.com/perses/perses/go-sdk/common"
	timeseriestable "github.com/perses/plugins/timeseriestable/sdk/go"
)

unit := common.DecimalUnit
timeseriestable.Format(common.Format{Unit: &unit, DecimalPlaces: 2})
```

Define the format of the values. Without format, the values are displayed as returned by the query.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/common"
	"github.com/perses/perses/go-sdk/dashboard"
	"github.com/perses/perses/go-sdk/panel"
	timeseriestable "github.com/perses/plugins/timeseriestable/sdk/go"
)

func main() {
	unit := common.DecimalUnit
	dashboard.New("Time Series Table Dashboard",
		dashboard.AddPanel("Time Series Data",
			panel.New(
				timeseriestable.Chart(
					timeseriestable.Format(common.Format{Unit: &unit, DecimalPlaces: 2}),
				),
			),
		),
	)
}
```
