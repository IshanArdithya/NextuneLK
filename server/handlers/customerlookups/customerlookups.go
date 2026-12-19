// Package customerlookups tells the add-client form whether an email or name
// already belongs to a customer.
package customerlookups

import (
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

type Lookup struct {
	Email string `json:"email"`
}

func (f *Lookup) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Email, rule.Required, rule.Max(255)))
}

func Show(r *web.Request) *web.Response {
	query, err := r.Query[Lookup]()
	if err != nil {
		return reply.Error(r, err)
	}

	match, err := actions.LookupCustomer(r, query.Email)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(match)
}
