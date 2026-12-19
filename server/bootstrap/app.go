package bootstrap

import (
	"os"
	"strings"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/postgres"
	"go.laravel.com/middleware"
	"go.laravel.com/web"

	"app/commands"
	"app/database/migrations"
	"app/database/schema"
	"app/models"
	"app/reply"
	"app/routes"
	"app/services"
)

// privateNetworks covers the Docker network and a reverse proxy on the same
// host, which is how this API is deployed.
const privateNetworks = "127.0.0.0/8,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7"

func Options() laravel.Options {
	return laravel.Options{
		Routes: laravel.Routes{
			Web:    routes.Web,
			API:    routes.API,
			Health: "/up",
		},
		Middleware: func(m *laravel.Middleware, cfg *config.Config) {
			m.Web.Append(auth.Session[models.User]{})
			// A ceiling for every request, below the routes' own limits: per
			// address for visitors, per admin once signed in.
			m.API.Append(middleware.ThrottlePerMinute(300).WithBucket("api"))
			m.Web.Append(middleware.ThrottlePerMinute(600).WithBucket("web"))
			m.Proxies = trustedProxies()
		},
		Errors: web.Errors{
			Render: func(r *web.Request, err error) *web.Response {
				if strings.HasPrefix(r.URL.Path, "/api/") {
					return reply.Error(r, err)
				}

				return nil
			},
		},

		Drivers:    []db.Driver{postgres.Driver},
		Migrations: migrations.All,
		Schema:     schema.Dumps,

		Commands: commands.All,
		Ticks:    []laravel.Tick{commands.SyncTick},

		Services: laravel.BuildServices(services.New),
	}
}

func trustedProxies() []string {
	value := os.Getenv("TRUSTED_PROXIES")
	if value == "" {
		value = privateNetworks
	}

	var proxies []string
	for proxy := range strings.SplitSeq(value, ",") {
		if proxy = strings.TrimSpace(proxy); proxy != "" {
			proxies = append(proxies, proxy)
		}
	}

	return proxies
}
