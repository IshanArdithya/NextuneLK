package routes

import (
	"go.laravel.com/config"
	"go.laravel.com/middleware"
	"go.laravel.com/rate"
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

	// The usage page times a burst of 21 of these to measure the visitor's
	// ping, jitter and lost requests, so this allows 3 tests a minute and 30
	// an hour from one address.
	route.Middleware(middleware.ThrottlePerMinute(63).WithLimits(rate.PerHour(630)).WithBucket("ping")).Get("/ping", func(*web.Request) *web.Response {
		return web.NoContent().WithHeader("Cache-Control", "no-store")
	})

	// Each lookup calls the panel, so it is capped per address on top of the
	// handler's own limit on wrong usernames and links.
	route.Middleware(middleware.ThrottlePerMinute(30).WithLimits(rate.PerHour(300)).WithBucket("usage")).Get("/external/getUsage/{key}", usage.Show)

	route.Prefix("/guides").Middleware(middleware.ThrottlePerMinute(120).WithBucket("guides")).Group(func(route *routing.Router) {
		route.Middleware(middleware.CacheHeaders{ETag: true}).Get("/", guides.Show)
		route.Get("/images/{name}", guideimages.Show)
	})
}
