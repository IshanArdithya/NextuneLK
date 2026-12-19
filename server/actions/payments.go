package actions

import (
	"cmp"
	"context"
	"strings"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/models"
)

// Pagination is the page summary the dashboard's tables read.
type Pagination struct {
	Total      int `json:"total"`
	Page       int `json:"page"`
	Limit      int `json:"limit"`
	TotalPages int `json:"totalPages"`
}

func paginate(total, page, limit int) Pagination {
	return Pagination{Total: total, Page: page, Limit: limit, TotalPages: (total + limit - 1) / limit}
}

// PageOf clamps a requested page and size to sane bounds.
func PageOf(page, limit, maxLimit int) (int, int) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 50
	}

	return page, min(limit, maxLimit)
}

type PaymentFilter struct {
	Status string
	Search string
	SortBy string
	// From and To bound the payment's creation day, both inclusive, in loc.
	From, To *date.Date
	Location *time.Location
	Page     int
	Limit    int
}

// ListPayments returns a page of payments, newest first unless sorted
// otherwise, with their preset and customer.
func ListPayments(ctx context.Context, f PaymentFilter) ([]models.Payment, Pagination, error) {
	q := model.Query[models.Payment]()
	if f.Status != "" && f.Status != "ALL" {
		q = q.WhereEq("status", f.Status)
	}
	loc := f.Location
	if loc == nil {
		loc = time.UTC
	}
	if f.From != nil {
		q = q.WhereGe("created_at", f.From.In(loc))
	}
	if f.To != nil {
		q = q.WhereLt("created_at", f.To.AddDays(1).In(loc))
	}
	if search := strings.TrimSpace(f.Search); search != "" {
		pattern := "%" + likeEscaper.Replace(search) + "%"
		q = q.WhereGroup(func(q *model.Builder[models.Payment]) *model.Builder[models.Payment] {
			return q.WhereLike("customer_email", pattern, false).OrWhereLike("customer_name", pattern, false)
		})
	}

	total, err := q.Count(ctx)
	if err != nil {
		return nil, Pagination{}, err
	}

	switch f.SortBy {
	case "oldest":
		q = q.OrderBy("created_at")
	case "amount_desc":
		q = q.OrderByDesc("amount_paid")
	case "amount_asc":
		q = q.OrderBy("amount_paid")
	default:
		q = q.OrderByDesc("created_at")
	}

	payments, err := q.With("preset", "customer").Offset((f.Page - 1) * f.Limit).Limit(f.Limit).Get(ctx)
	if err != nil {
		return nil, Pagination{}, err
	}

	return payments, paginate(total, f.Page, f.Limit), nil
}

// CustomerPayments lists a customer's payments by customer ID, falling back to
// the email snapshot for payments recorded before the customer existed. A
// client email narrows them to the payments for that client, plus the
// customer's payments that belong to no client (older ones of a customer with
// several clients), so none drop out of sight.
func CustomerPayments(ctx context.Context, identifier, clientEmail string) ([]models.Payment, error) {
	q := model.Query[models.Payment]().
		WhereGroup(func(q *model.Builder[models.Payment]) *model.Builder[models.Payment] {
			return q.WhereEq("customer_id", identifier).OrWhereLike("customer_email", likeEscaper.Replace(identifier), false)
		})
	if clientEmail != "" {
		q = q.WhereGroup(func(q *model.Builder[models.Payment]) *model.Builder[models.Payment] {
			return q.WhereEq("client_email", clientEmail).OrWhereGroup(func(q *model.Builder[models.Payment]) *model.Builder[models.Payment] {
				return q.WhereNull("client_email")
			})
		})
	}

	return q.With("preset").OrderByDesc("created_at").Get(ctx)
}

type NewPayment struct {
	CustomerID  string
	InboundID   int64
	AmountPaid  float64
	Currency    string
	Status      models.PaymentStatus
	PaymentDate *time.Time
	CycleStart  *time.Time
	CycleEnd    *time.Time
	QuotaGB     *float64
	Notes       string
	PresetID    string
	// ClientEmail, when it names a client of the same customer, ties the
	// payment to that client.
	ClientEmail string
}

// RecordPayment adds a payment for a customer, snapshotting their name and
// email so the history survives the customer being renamed or archived.
func RecordPayment(ctx context.Context, in NewPayment) (*models.Payment, error) {
	customer, err := resolveCustomer(ctx, CustomerChoice{Action: "link", ID: in.CustomerID})
	if err != nil {
		return nil, err
	}
	preset, err := findPreset(ctx, in.PresetID)
	if err != nil {
		return nil, err
	}

	now := date.Now(ctx)
	payment := models.Payment{
		CustomerID:    &customer.ID,
		CustomerEmail: customer.Email,
		CustomerName:  customer.DisplayName(),
		InboundID:     in.InboundID,
		QuotaGB:       in.QuotaGB,
		AmountPaid:    in.AmountPaid,
		Currency:      in.Currency,
		Status:        cmp.Or(in.Status, models.PaymentUnpaid),
		PaymentDate:   in.PaymentDate,
		CycleStart:    in.CycleStart,
		CycleEnd:      in.CycleEnd,
		Notes:         nonEmpty(in.Notes, ""),
	}
	if payment.CycleStart == nil {
		payment.CycleStart = &now
	}
	if payment.Status == models.PaymentPaid && payment.PaymentDate == nil {
		payment.PaymentDate = &now
	}
	if preset != nil {
		payment.PresetID = &preset.ID
		if payment.Currency == "" {
			payment.Currency = preset.Currency
		}
		if payment.QuotaGB == nil {
			payment.QuotaGB = &preset.QuotaGB
		}
	}

	if in.ClientEmail != "" {
		link, err := model.Query[models.ClientLink]().WhereEq("panel_email", in.ClientEmail).WhereEq("customer_id", customer.ID).First(ctx)
		if err != nil && !db.IsNotFound(err) {
			return nil, err
		}
		if err == nil {
			payment.ClientLinkID, payment.ClientEmail = &link.ID, &link.PanelEmail
		}
	}

	if err := model.Create(ctx, &payment); err != nil {
		return nil, err
	}

	return &payment, nil
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`)
