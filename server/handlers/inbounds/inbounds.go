// Package inbounds lists the panel's inbounds with their clients.
package inbounds

import (
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

func Index(r *web.Request) *web.Response {
	inbounds, err := actions.Inbounds(r)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(inbounds)
}
