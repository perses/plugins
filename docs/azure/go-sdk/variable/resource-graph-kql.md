# Azure Resource Graph KQL Variable Go SDK

## Constructor

```golang
import resourcegraphkqlvariable "github.com/perses/plugins/azure/sdk/go/variable/azure-resource-graph-kql-variable"

var options []resourcegraphkqlvariable.Option
resourcegraphkqlvariable.AzureResourceGraphKQL("Resources | project name, type", "name", options...)
```

Need to provide the KQL expression, the name of the column used as the option value, and a list of options.

## Default options

- [KQLQuery()](#kqlquery): with the expression provided in the constructor.
- [ValueColumnName()](#valuecolumnname): with the column name provided in the constructor.

## Available options

#### KQLQuery

```golang
import resourcegraphkqlvariable "github.com/perses/plugins/azure/sdk/go/variable/azure-resource-graph-kql-variable"

resourcegraphkqlvariable.KQLQuery("Resources | project name, type")
```

Define the KQL expression executed against Azure Resource Graph.
Supports [variables](https://perses.dev/perses/docs/concepts/variable/#using-variables).

#### Subscriptions

```golang
import resourcegraphkqlvariable "github.com/perses/plugins/azure/sdk/go/variable/azure-resource-graph-kql-variable"

resourcegraphkqlvariable.Subscriptions("00000000-0000-0000-0000-000000000000")
```

Define the subscription UUIDs to scope the query to. Mutually exclusive with `ManagementGroups`. If neither is provided, Azure will default to all subscriptions the user can access.
Supports [variables](https://perses.dev/perses/docs/concepts/variable/#using-variables).
Variables containing multiple values **must** use CSV format (e.g. `${myvariable:csv}`) to be split and parsed correctly.

#### ManagementGroups

```golang
import resourcegraphkqlvariable "github.com/perses/plugins/azure/sdk/go/variable/azure-resource-graph-kql-variable"

resourcegraphkqlvariable.ManagementGroups("my-management-group")
```

Define the management groups to scope the query to. Mutually exclusive with `Subscriptions`. If neither is provided, Azure will default to all subscriptions the user can access.
Supports [variables](https://perses.dev/perses/docs/concepts/variable/#using-variables).
Variables containing multiple values **must** use CSV format (e.g. `${myvariable:csv}`) to be split and parsed correctly.

#### LabelColumnName

```golang
import resourcegraphkqlvariable "github.com/perses/plugins/azure/sdk/go/variable/azure-resource-graph-kql-variable"

resourcegraphkqlvariable.LabelColumnName("label")
```

Define the column of the result used as the displayed label of each option. If not provided, uses the same value as the `ValueColumnName`

#### ValueColumnName

```golang
import resourcegraphkqlvariable "github.com/perses/plugins/azure/sdk/go/variable/azure-resource-graph-kql-variable"

resourcegraphkqlvariable.ValueColumnName("value")
```

Define the column of the result used as the value of each option.

#### Datasource

```golang
import resourcegraphkqlvariable "github.com/perses/plugins/azure/sdk/go/variable/azure-resource-graph-kql-variable"

resourcegraphkqlvariable.Datasource("azureResourceManager")
```

Define the `AzureResourceManagerDatasource` the variable will use.
Supports [variables](https://perses.dev/perses/docs/concepts/variable/#using-variables).

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	listvariable "github.com/perses/perses/go-sdk/variable/list-variable"
	resourcegraphkqlvariable "github.com/perses/plugins/azure/sdk/go/variable/azure-resource-graph-kql-variable"
)

func main() {
	dashboard.New("Azure Dashboard",
		dashboard.AddVariable("resourceName",
			listvariable.List(
				resourcegraphkqlvariable.AzureResourceGraphKQL("Resources | project name, type", "type",
					resourcegraphkqlvariable.LabelColumnName("name"),
					resourcegraphkqlvariable.Datasource("azureResourceManager"),
				),
				listvariable.DisplayName("Resource"),
			),
		),
	)
}
```
