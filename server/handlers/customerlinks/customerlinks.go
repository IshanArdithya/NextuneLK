// Package customerlinks links a panel client to the customer who pays for it.
package customerlinks

import (
	"strings"

	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

type Link struct {
	// ClientID is the panel's record ID of the client.
	ClientID    int64  `json:"clientId"`
	ClientEmail string `json:"clientEmail"`
	CustomerID  string `json:"customerId"`
	// Customer is an email or a name; a new customer is made when none matches.
	Customer string `json:"customer"`
}

func (f *Link) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.ClientID, rule.Required, rule.Min(int64(1))),
		rule.Field(&f.ClientEmail, rule.Max(100)),
		rule.Field(&f.Customer, rule.When(f.CustomerID == "", rule.Required), rule.Max(255)),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[Link]()
	if err != nil {
		return reply.Error(r, err)
	}

	choice := actions.CustomerChoice{ID: form.CustomerID}
	if customer := strings.TrimSpace(form.Customer); strings.Contains(customer, "@") {
		choice.Email = strings.ToLower(customer)
	} else {
		choice.Name = customer
	}

	customer, link, err := actions.LinkCustomer(r, form.ClientID, choice)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Customer linked.", map[string]any{"customerId": customer.ID, "customer": customer, "linkId": link.ID})
}

type Unlink struct {
	ClientID    int64  `json:"clientId"`
	ClientEmail string `json:"clientEmail"`
}

func (f *Unlink) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.ClientID, rule.Required, rule.Min(int64(1))),
		rule.Field(&f.ClientEmail, rule.Max(100)),
	)
}

func Destroy(r *web.Request) *web.Response {
	form, err := r.Validate[Unlink]()
	if err != nil {
		return reply.Error(r, err)
	}

	if err := actions.UnlinkCustomer(r, form.ClientID); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Customer unlinked.", nil)
}
