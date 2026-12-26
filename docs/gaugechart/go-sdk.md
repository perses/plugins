# GaugeChart Go SDK

## Constructor

```golang
import "github.com/perses/plugins/gaugechart/sdk/go"

var options []gauge.Option
gauge.Chart(options...)
```

Need a list of options.

## Default options

- Calculation(): last

## Available options

### Calculation

```golang
import (
	"github.com/perses/perses/go-sdk/common"
    "github.com/perses/plugins/gaugechart/sdk/go"
)

gauge.Calculation(common.LastCalculation)
```

Define the chart calculation.

### Format

```golang
import (
    "github.com/perses/perses/go-sdk/common"
    "github.com/perses/plugins/gaugechart/sdk/go"
)

gauge.Format(common.Format{...})
```

Define the chart format.

### Thresholds

```golang
import (
    "github.com/perses/perses/go-sdk/common"
    "github.com/perses/plugins/gaugechart/sdk/go"
)

gauge.Thresholds(common.Thresholds{...})
```

Define chart thresholds.

### Max

```golang
import "github.com/perses/plugins/gaugechart/sdk/go"

gauge.Max(20)
```

Define the chart max value.

### Legend

```golang
import gauge "github.com/perses/plugins/gaugechart/sdk/go"

gauge.Legend(gauge.LegendSpec{Show: true})
```

Configure whether to show the gauge legend.

### Mode

```golang
import gauge "github.com/perses/plugins/gaugechart/sdk/go"

gauge.Mode(gauge.ModeRing) // or gauge.ModeClassic
```

Define the gauge visualization mode (`classic` by default, or `ring`).

### Ring

```golang
import gauge "github.com/perses/plugins/gaugechart/sdk/go"

showThresholds := true
startAngle := 200.0
endAngle := -20.0
thickness := 12.0
roundCap := true

gauge.Ring(gauge.RingSpec{
	Layout:         gauge.RingLayoutConcentric, // or gauge.RingLayoutStack
	ShowThresholds: &showThresholds,
	StartAngle:     &startAngle,
	EndAngle:       &endAngle,
	Thickness:      &thickness,
	RoundCap:       &roundCap,
})
```

Configure ring-mode options when `Mode(gauge.ModeRing)` is used.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/common"
	"github.com/perses/perses/go-sdk/dashboard"
	panelgroup "github.com/perses/perses/go-sdk/panel-group"
	"github.com/perses/plugins/gaugechart/sdk/go"
)

func main() {
	dashboard.New("Example Dashboard",
		dashboard.AddPanelGroup("Resource usage",
			panelgroup.AddPanel("Container memory",
				gauge.Chart(
					gauge.Calculation(common.LastCalculation),
					gauge.Format(common.Format{
						Unit: common.BytesUnit,
					}),
					gauge.Max(20),
				),
			),
		),
	)
}
```
