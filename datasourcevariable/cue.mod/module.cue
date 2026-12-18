module: "github.com/perses/plugins/datasourcevariable@v0"
language: version: "v0.18.0"
source: kind:      "git"
deps: {
	"github.com/perses/perses/cue@v0": {
		v:       "v0.55.0-rc.1"
		default: true
	}
	"github.com/perses/plugins/jaeger@v0": {
		v:       "v0.2.0-beta.7"
		default: true
	}
	"github.com/perses/plugins/loki@v0": {
		v:       "v0.7.0-beta.7"
		default: true
	}
	"github.com/perses/plugins/opensearch@v0": {
		v:       "v0.2.0-beta.7"
		default: true
	}
	"github.com/perses/plugins/prometheus@v0": {
		v:       "v0.59.0-beta.7"
		default: true
	}
	"github.com/perses/plugins/pyroscope@v0": {
		v:       "v0.7.0-beta.7"
		default: true
	}
	"github.com/perses/plugins/tempo@v0": {
		v:       "v0.60.0-beta.7"
		default: true
	}
	"github.com/perses/shared/cue@v0": {
		v:       "v0.56.0-beta.6"
		default: true
	}
	"github.com/perses/spec/cue@v0": {
		v:       "v0.4.0-beta.2"
		default: true
	}
}
