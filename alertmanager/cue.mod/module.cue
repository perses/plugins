module: "github.com/perses/plugins/alertmanager@v0"
language: version: "v0.18.0"
source: kind:      "git"
deps: {
	"github.com/perses/shared/cue@v0": {
		v:       "v0.56.0-beta.4"
		default: true
	}
	"github.com/perses/spec/cue@v0": {
		v:       "v0.3.0"
		default: true
	}
}
