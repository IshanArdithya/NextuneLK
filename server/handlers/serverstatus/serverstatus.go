// Package serverstatus shows the panel host's health on the dashboard.
package serverstatus

import (
	"go.laravel.com/web"

	"app/reply"
	"app/services"
)

func Show(r *web.Request) *web.Response {
	status, err := services.From(r).Panel.ServerStatus(r)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(status)
}
