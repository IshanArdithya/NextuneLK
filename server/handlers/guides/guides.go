// Package guides shows the setup guides: published ones to everyone, and
// every one, drafts included, to the admin's editor.
package guides

import (
	"encoding/json/jsontext"

	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

// Show answers the public site from memory. The route's CacheHeaders
// middleware compares the ETag and answers 304 when the browser has it.
func Show(r *web.Request) *web.Response {
	page, err := actions.PublishedGuides(r)
	if err != nil {
		return reply.Error(r, err)
	}

	return web.JSON(jsontext.Value(page.Body)).
		WithHeader("ETag", page.ETag).
		WithHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=600")
}

func Index(r *web.Request) *web.Response {
	guides, err := actions.LoadGuides(r, true)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(guides)
}
