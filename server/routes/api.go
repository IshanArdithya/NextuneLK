package routes

import (
	"go.laravel.com/config"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	"app/handlers/guideimages"
	"app/handlers/guides"
	"app/handlers/usage"
	"app/reply"
)

// API holds the public, stateless endpoints under /api.
func API(route *routing.Router, cfg *config.Config) {
	route.Get("/health", func(*web.Request) *web.Response {
		return reply.OK(map[string]string{"status": "ok"})
	})

	route.Middleware(middleware.ThrottlePerMinute(30)).Get("/external/getUsage/{key}", usage.Show)

	route.Prefix("/guides").Middleware(middleware.ThrottlePerMinute(120)).Group(func(route *routing.Router) {
		route.Middleware(middleware.CacheHeaders{ETag: true}).Get("/", guides.Show)
		route.Get("/images/{name}", guideimages.Show)
	})
}
