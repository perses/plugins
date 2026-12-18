# Azure Resource Manager Datasource Go SDK

## Constructor

```golang
import resourcemanagerdatasource "github.com/perses/plugins/azure/sdk/go/datasource/azure-resource-manager-datasource"

var options []resourcemanagerdatasource.Option
resourcemanagerdatasource.AzureResourceManager(options...)
```

Need a list of options. At least direct URL or proxy URL, in order to work.

## Default options

- [HTTPProxy(..., http.AllowedEndpoints())](#proxy): When a HTTPProxy is constructed, the default list of allowed endpoints is automatically attached as well.

## Available options

#### Direct URL

```golang
import resourcemanagerdatasource "github.com/perses/plugins/azure/sdk/go/datasource/azure-resource-manager-datasource"

resourcemanagerdatasource.DirectURL(resourcemanagerdatasource.AzureManagementAPIURL)
```

Configure the access to the Azure Resource Manager endpoint with a direct URL. Note: Since Azure generally requires credentials to access anything, it may be more appropriate to instead use proxy configuration with a secret.

#### Proxy

```golang
import resourcemanagerdatasource "github.com/perses/plugins/azure/sdk/go/datasource/azure-resource-manager-datasource"

resourcemanagerdatasource.HTTPProxy(resourcemanagerdatasource.AzureManagementAPIURL, httpProxyOptions...)
```

Configure the access to the Azure Resource Manager endpoint with a proxy URL. Includes default configuration for allowed
endpoints to target the Azure API. More info at [HTTP Proxy](https://perses.dev/perses/docs/dac/go/helper/http-proxy).

#### MaxRequestsPerQuery

```golang
import resourcemanagerdatasource "github.com/perses/plugins/azure/sdk/go/datasource/azure-resource-manager-datasource"

resourcemanagerdatasource.MaxRequestsPerQuery(5)
```

Caps how many paginated requests are issued to collect all the results of a query.
Each request can fetch up to 1000 results.
Once hitting the request cap, further results are ignored (i.e. only `maxRequestsPerQuery * 1000` results are fetched).
Defaults to 5 (5000 results).

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"

	resourcemanagerdatasource "github.com/perses/plugins/azure/sdk/go/datasource/azure-resource-manager-datasource"
)

func main() {
	dashboard.New("Azure Dashboard",
		dashboard.AddDatasource("azureResourceManager", resourcemanagerdatasource.AzureResourceManager(
			resourcemanagerdatasource.DirectURL(resourcemanagerdatasource.AzureManagementAPIURL),
		)),
	)
}
```
