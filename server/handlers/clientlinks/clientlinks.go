// Package clientlinks returns a client's share links as the panel builds them,
// so every transport and security setting the inbound uses is in the link.
package clientlinks

import (
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/reply"
	"app/services"
)

type Query struct {
	Email string `json:"email"`
}

func (f *Query) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Email, rule.Required, rule.Max(100)))
}

func Show(r *web.Request) *web.Response {
	query, err := r.Query[Query]()
	if err != nil {
		return reply.Error(r, err)
	}

	links, err := services.From(r).Panel.Links(r, query.Email)
	if err != nil {
		return reply.Error(r, err)
	}
	if links == nil {
		links = []string{}
	}

	return reply.OK(links)
}
