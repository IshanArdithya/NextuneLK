// Package usage answers the public usage page, where clients look up their
// own quota and expiry by their private link (the subscription ID) or, when
// allowed, by their panel email.
package usage

import (
	"net/http"
	"time"

	"go.laravel.com/rate"
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

var missLimit = rate.Per(10, 10*time.Minute)

func Show(r *web.Request) *web.Response {
	key := r.PathValue("key")
	if key == "" || len(key) > 255 {
		return reply.Error(r, reply.Invalid("email", "Enter the email your account uses."))
	}

	// Wrong usernames and links have a limit of their own, so nobody can
	// guess their way through the clients.
	missKey := "usage-miss:" + r.IP()
	if _, err := rate.Check(r, missKey, missLimit); err != nil {
		return web.Fail(err)
	}

	usage, err := actions.ClientUsage(r, key)
	if err != nil {
		if web.StatusOf(err) == http.StatusNotFound {
			_ = rate.Hit(r, missKey, missLimit)
		}

		return reply.Error(r, err)
	}

	return web.JSON(usage)
}
