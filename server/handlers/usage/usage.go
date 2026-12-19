// Package usage answers the public usage page, where clients look up their
// own quota and expiry by their private link (the subscription ID) or, when
// allowed, by their panel email.
package usage

import (
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

func Show(r *web.Request) *web.Response {
	key := r.PathValue("key")
	if key == "" || len(key) > 255 {
		return reply.Error(r, reply.Invalid("email", "Enter the email your account uses."))
	}

	usage, err := actions.ClientUsage(r, key)
	if err != nil {
		return reply.Error(r, err)
	}

	return web.JSON(usage)
}
