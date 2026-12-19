package routes

import (
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"

	"app/accounts"
	"app/handlers/clientcycles"
	"app/handlers/clientlinks"
	"app/handlers/clients"
	"app/handlers/clientsyncs"
	"app/handlers/customerdeletions"
	"app/handlers/customerlinks"
	"app/handlers/customerlookups"
	"app/handlers/customers"
	"app/handlers/guideapps"
	"app/handlers/guidedevices"
	"app/handlers/guideimages"
	"app/handlers/guideorders"
	"app/handlers/guideproblems"
	"app/handlers/guides"
	"app/handlers/inbounds"
	"app/handlers/linkreports"
	"app/handlers/passwords"
	"app/handlers/payments"
	"app/handlers/presets"
	"app/handlers/serverstatus"
	"app/handlers/sessions"
	"app/handlers/setup"
	"app/services"
)

// Web holds the dashboard's JSON API. It lives on the web middleware group
// for its session cookie and CSRF protection, under the same /api prefix the
// frontend proxies to this server.
func Web(route *routing.Router, cfg *config.Config) {
	api := route.Prefix("/api").JSON()

	api.Prefix("/auth").Group(func(route *routing.Router) {
		route.Get("/session", sessions.Show)
		route.Middleware(middleware.ThrottlePerMinute(10)).Post("/login", sessions.Store)
		route.Post("/logout", sessions.Destroy)
	})

	signedIn := api.Prefix("/admin").Middleware(auth.Authenticate{})
	signedIn.Post("/auth/finalize-setup", setup.Store)

	admin := signedIn.Middleware(accounts.SetupComplete{})
	admin.Put("/auth/password", passwords.Update)
	admin.Get("/server/status", serverstatus.Show)
	admin.Get("/inbounds", inbounds.Index)
	admin.Get("/client-links/report", linkreports.Show)

	admin.Prefix("/client").Group(func(route *routing.Router) {
		route.Post("/add", clients.Store)
		route.Put("/update", clients.Update)
		route.Post("/delete", clients.Destroy)
		route.Post("/sync", clientsyncs.Store)
		route.Post("/reset-cycle", clientcycles.Store)
		route.Get("/check-email", customerlookups.Show)
		route.Get("/links", clientlinks.Show)
		route.Post("/link", customerlinks.Store)
		route.Post("/unlink", customerlinks.Destroy)
	})

	admin.Prefix("/customers").Group(func(route *routing.Router) {
		route.Get("/", customers.Index)
		route.Post("/", customers.Store)
		route.Get("/{customer}", customers.Show)
		route.Get("/{customer}/deletion-stats", customerdeletions.Show)
		route.Put("/{customer}", customers.Update)
		route.Delete("/{customer}", customers.Destroy)
	})

	admin.Prefix("/payments").Group(func(route *routing.Router) {
		route.Get("/all", payments.Index)
		route.Get("/{customer}", payments.Show)
		route.Post("/", payments.Store)
		route.Put("/{payment}", payments.Update)
		route.Delete("/{payment}", payments.Destroy)
	})

	admin.Prefix("/presets").Group(func(route *routing.Router) {
		route.Get("/", presets.Index)
		route.Get("/all", presets.All)
		route.Post("/", presets.Store)
		route.Put("/{preset}", presets.Update)
		route.Delete("/{preset}", presets.Destroy)
	})

	admin.Prefix("/guides").Middleware(services.ForgetGuides{}).Group(func(route *routing.Router) {
		route.Get("/", guides.Index)
		route.Post("/devices", guidedevices.Store)
		route.Put("/devices/{device}", guidedevices.Update)
		route.Delete("/devices/{device}", guidedevices.Destroy)
		route.Post("/apps", guideapps.Store)
		route.Put("/apps/{app}", guideapps.Update)
		route.Delete("/apps/{app}", guideapps.Destroy)
		route.Put("/order", guideorders.Update)
		route.Put("/problems", guideproblems.Update)
		route.Post("/images", guideimages.Store)
	})
}
