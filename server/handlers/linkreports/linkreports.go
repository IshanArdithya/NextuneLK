// Package linkreports shows what the one-off copy of the old services links
// onto the client links found.
package linkreports

import (
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

func Show(r *web.Request) *web.Response {
	report, err := actions.LegacyLinksReport(r)
	if err != nil {
		return reply.Error(r, err)
	}
	if report == nil {
		return reply.OK(nil)
	}

	return reply.OK(report)
}
