// Package customerdeletions shows what removing a customer would affect.
package customerdeletions

import (
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

func Show(r *web.Request) *web.Response {
	stats, err := actions.CustomerDeletionStats(r, r.PathValue("customer"))
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(stats)
}
