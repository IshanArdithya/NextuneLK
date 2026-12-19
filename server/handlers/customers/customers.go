// Package customers manages the people who pay for clients.
package customers

import (
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/models"
	"app/reply"
)

var statuses = []models.CustomerStatus{models.CustomerActive, models.CustomerSuspended, models.CustomerArchived}

type Filters struct {
	Search string `json:"search"`
	Status string `json:"status"`
	SortBy string `json:"sortBy"`
	Page   int    `json:"page"`
	Limit  int    `json:"limit"`
}

func Index(r *web.Request) *web.Response {
	f, err := r.Query[Filters]()
	if err != nil {
		return reply.Error(r, err)
	}

	page, limit := actions.PageOf(f.Page, f.Limit, 1000)
	customers, pagination, err := actions.ListCustomers(r, actions.CustomerFilter{Search: f.Search, Status: f.Status, SortBy: f.SortBy, Page: page, Limit: limit})
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.With("", map[string]any{"obj": customers, "pagination": pagination})
}

func Show(r *web.Request) *web.Response {
	customer, err := actions.ShowCustomer(r, r.PathValue("customer"))
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(customer)
}

type CustomerForm struct {
	Name   *string               `json:"name"`
	Email  *string               `json:"email" transform:"lowercase"`
	Notes  *string               `json:"notes"`
	Status models.CustomerStatus `json:"status"`
	ignore *models.Customer
}

func (f *CustomerForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.When(f.Email == nil, rule.Required), rule.Max(255)),
		rule.Field(&f.Email, rule.Email, rule.Max(255), model.Unique[models.Customer]("email").IgnoreCase().Ignore(f.ignore).Message("Another customer already uses this email.")),
		rule.Field(&f.Notes, rule.Max(2000)),
		rule.Field(&f.Status, rule.In(statuses...)),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[CustomerForm]()
	if err != nil {
		return reply.Error(r, err)
	}

	customer := models.Customer{Name: form.Name, Email: form.Email, Notes: form.Notes, Status: form.Status}
	if err := model.Create(r, &customer); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Customer created.", customer)
}

// EditCustomer carries only the fields the drawer changed.
type EditCustomer struct {
	Name   validation.Sometimes[*string]               `json:"name"`
	Email  validation.Sometimes[*string]               `json:"email" transform:"lowercase"`
	Notes  validation.Sometimes[*string]               `json:"notes"`
	Status validation.Sometimes[models.CustomerStatus] `json:"status"`
	ignore *models.Customer
}

func (f *EditCustomer) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Max(255)),
		rule.Field(&f.Email, rule.Email, rule.Max(255), model.Unique[models.Customer]("email").IgnoreCase().Ignore(f.ignore).Message("Another customer already uses this email.")),
		rule.Field(&f.Notes, rule.Max(2000)),
		rule.Field(&f.Status, rule.Required, rule.In(statuses...)),
	)
}

func Update(r *web.Request) *web.Response {
	customer, err := model.Find[models.Customer](r, r.PathValue("customer"))
	if err != nil {
		return reply.Error(r, err)
	}

	form := EditCustomer{ignore: &customer}
	if err := r.ValidateInto(&form); err != nil {
		return reply.Error(r, err)
	}

	name := form.Name.Value
	if !form.Name.Present {
		name = customer.Name
	}
	email := form.Email.Value
	if !form.Email.Present {
		email = customer.Email
	}
	if name == nil && email == nil {
		return reply.Error(r, reply.Invalid("name", "A customer needs a name or an email."))
	}

	err = model.Update(r, &customer, db.Values{
		"name":   form.Name,
		"email":  form.Email,
		"notes":  form.Notes,
		"status": form.Status,
	})
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Customer updated.", customer)
}

func Destroy(r *web.Request) *web.Response {
	customer, err := model.Find[models.Customer](r, r.PathValue("customer"))
	if err != nil {
		return reply.Error(r, err)
	}

	archived, err := actions.RemoveCustomer(r, &customer)
	if err != nil {
		return reply.Error(r, err)
	}
	if archived {
		return reply.Message("The customer has payment history, so they were archived instead of deleted.", map[string]any{"archived": true})
	}

	return reply.Message("Customer deleted.", map[string]any{"archived": false})
}
