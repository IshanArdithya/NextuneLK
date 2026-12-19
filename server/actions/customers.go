package actions

import (
	"context"
	"strings"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/models"
)

// CustomerSummary is a customer row with the billing totals the list shows.
type CustomerSummary struct {
	models.Customer
	TotalPaid     float64        `json:"totalPaid"`
	UnpaidCount   int            `json:"unpaidCount"`
	TotalPayments int            `json:"totalPayments"`
	LinkedClients []LinkedClient `json:"linkedClients"`
}

// LinkedClient is a panel client a customer pays for.
type LinkedClient struct {
	// ID is the link's ID; ClientID the panel's record ID of the client.
	ID       string `json:"id"`
	ClientID int64  `json:"clientId"`
	Email    string `json:"email"`
}

func linkedClients(links []models.ClientLink) []LinkedClient {
	clients := make([]LinkedClient, 0, len(links))
	for _, link := range links {
		clients = append(clients, LinkedClient{ID: link.ID, ClientID: link.PanelClientID, Email: link.PanelEmail})
	}

	return clients
}

func byEmail(q *model.Builder[models.ClientLink]) *model.Builder[models.ClientLink] {
	return q.OrderBy("panel_email").OrderBy("id")
}

type CustomerFilter struct {
	Search string
	Status string
	SortBy string
	Page   int
	Limit  int
}

func ListCustomers(ctx context.Context, f CustomerFilter) ([]CustomerSummary, Pagination, error) {
	q := model.Query[models.Customer]()
	if f.Status != "" && f.Status != "ALL" {
		q = q.WhereEq("status", f.Status)
	}
	if search := strings.TrimSpace(f.Search); search != "" {
		pattern := "%" + likeEscaper.Replace(search) + "%"
		q = q.WhereGroup(func(q *model.Builder[models.Customer]) *model.Builder[models.Customer] {
			return q.WhereLike("email", pattern, false).OrWhereLike("name", pattern, false)
		})
	}

	total, err := q.Count(ctx)
	if err != nil {
		return nil, Pagination{}, err
	}

	switch f.SortBy {
	case "name":
		q = q.OrderByRaw("lower(coalesce(name, email, '')) asc")
	case "email":
		q = q.OrderByRaw("lower(coalesce(email, '')) asc")
	case "oldest":
		q = q.OrderBy("created_at")
	default:
		q = q.OrderByDesc("created_at")
	}

	customers, err := q.With("payments").WithQuery("client_links", byEmail).Offset((f.Page - 1) * f.Limit).Limit(f.Limit).Get(ctx)
	if err != nil {
		return nil, Pagination{}, err
	}

	summaries := make([]CustomerSummary, 0, len(customers))
	for _, customer := range customers {
		summary := CustomerSummary{Customer: customer, TotalPayments: len(customer.Payments), LinkedClients: linkedClients(customer.ClientLinks)}
		for _, payment := range customer.Payments {
			switch payment.Status {
			case models.PaymentPaid:
				summary.TotalPaid += payment.AmountPaid
			case models.PaymentUnpaid:
				summary.UnpaidCount++
			}
		}
		summary.Payments, summary.ClientLinks = nil, nil
		summaries = append(summaries, summary)
	}

	return summaries, paginate(total, f.Page, f.Limit), nil
}

// CustomerDetail is a customer with their payments, newest first, and the
// clients they pay for.
type CustomerDetail struct {
	models.Customer
	LinkedClients []LinkedClient `json:"linkedClients"`
}

func ShowCustomer(ctx context.Context, id string) (CustomerDetail, error) {
	customer, err := model.Query[models.Customer]().
		WithQuery("client_links", byEmail).
		WithQuery("payments", func(q *model.Builder[models.Payment]) *model.Builder[models.Payment] {
			return q.OrderByDesc("created_at")
		}).
		WhereEq("id", id).
		First(ctx)
	if err != nil {
		return CustomerDetail{}, err
	}
	if customer.Payments == nil {
		customer.Payments = []models.Payment{}
	}

	return CustomerDetail{Customer: customer, LinkedClients: linkedClients(customer.ClientLinks)}, nil
}

type DeletionStats struct {
	LinkedClients  int     `json:"linkedClients"`
	UnpaidPayments int     `json:"unpaidPayments"`
	TotalOwed      float64 `json:"totalOwed"`
}

func CustomerDeletionStats(ctx context.Context, id string) (DeletionStats, error) {
	var stats DeletionStats
	linked, err := model.Query[models.ClientLink]().WhereEq("customer_id", id).Count(ctx)
	if err != nil {
		return stats, err
	}
	unpaid, err := model.Query[models.Payment]().WhereEq("customer_id", id).WhereEq("status", models.PaymentUnpaid).Get(ctx)
	if err != nil {
		return stats, err
	}

	stats.LinkedClients = linked
	stats.UnpaidPayments = len(unpaid)
	for _, payment := range unpaid {
		stats.TotalOwed += payment.AmountPaid
	}

	return stats, nil
}

// RemoveCustomer unlinks the customer's clients, then archives the customer
// when they have payment history and deletes them otherwise. It reports
// whether the customer was archived.
func RemoveCustomer(ctx context.Context, customer *models.Customer) (archived bool, err error) {
	err = db.Transaction(ctx, func(ctx context.Context) error {
		if _, err := model.Query[models.ClientLink]().WhereEq("customer_id", customer.ID).Update(ctx, db.Values{"customer_id": nil}); err != nil {
			return err
		}

		hasPayments, err := model.Query[models.Payment]().WhereEq("customer_id", customer.ID).Exists(ctx)
		if err != nil {
			return err
		}
		if hasPayments {
			archived = true

			return model.Update(ctx, customer, db.Values{"status": models.CustomerArchived})
		}

		return model.Delete(ctx, customer)
	})

	return archived, err
}

// CustomerMatch is what the add-client form shows when its email or name
// already belongs to a customer.
type CustomerMatch struct {
	Exists   bool           `json:"exists"`
	Customer *MatchedPerson `json:"customer,omitzero"`
}

type MatchedPerson struct {
	ID            string                `json:"id"`
	Email         *string               `json:"email"`
	Name          *string               `json:"name"`
	Status        models.CustomerStatus `json:"status"`
	LinkedClients []LinkedClient        `json:"linkedClients"`
	TotalPayments int                   `json:"totalPayments"`
}

func LookupCustomer(ctx context.Context, emailOrName string) (CustomerMatch, error) {
	customer, err := resolveCustomer(ctx, CustomerChoice{Email: emailOrName, Name: emailOrName})
	if err != nil || customer == nil {
		return CustomerMatch{}, err
	}

	links, err := byEmail(model.Query[models.ClientLink]().WhereEq("customer_id", customer.ID)).Get(ctx)
	if err != nil {
		return CustomerMatch{}, err
	}
	payments, err := model.Query[models.Payment]().WhereEq("customer_id", customer.ID).Count(ctx)
	if err != nil {
		return CustomerMatch{}, err
	}

	return CustomerMatch{Exists: true, Customer: &MatchedPerson{
		ID:            customer.ID,
		Email:         customer.Email,
		Name:          customer.Name,
		Status:        customer.Status,
		LinkedClients: linkedClients(links),
		TotalPayments: payments,
	}}, nil
}
