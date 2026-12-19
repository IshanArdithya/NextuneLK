// Package clientsyncs brings the client links in step with the panel on demand.
package clientsyncs

import (
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

func Store(r *web.Request) *web.Response {
	result, err := actions.SyncPanel(r)
	if err != nil {
		return reply.Error(r, err)
	}
	if result.Skipped {
		return reply.Message("The panel listed no clients, so nothing was removed. Check the panel and sync again.", result)
	}

	return reply.Message(actions.DescribeSync(result), result)
}
