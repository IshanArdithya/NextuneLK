// Package payments records what customers paid for each billing cycle.
package payments

import (
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/models"
	"app/reply"
)

var statuses = []models.PaymentStatus{models.PaymentPaid, models.PaymentUnpaid, models.PaymentRefunded}

type Filters struct {
	Status    string     `json:"status"`
	Search    string     `json:"email"`
	SortBy    string     `json:"sortBy"`
	StartDate *date.Date `json:"startDate"`
	EndDate   *date.Date `json:"endDate"`
	// TZ is the browser's IANA time zone, so a date range means the admin's days.
	TZ    string `json:"tz"`
	Page  int    `json:"page"`
	Limit int    `json:"limit"`
}

func Index(r *web.Request) *web.Response {
	f, err := r.Query[Filters]()
	if err != nil {
		return reply.Error(r, err)
	}

	loc, err := time.LoadLocation(f.TZ)
	if err != nil || f.TZ == "" {
		loc = time.UTC
	}
	page, limit := actions.PageOf(f.Page, f.Limit, 10000)
	payments, pagination, err := actions.ListPayments(r, actions.PaymentFilter{
		Status:   f.Status,
		Search:   f.Search,
		SortBy:   f.SortBy,
		From:     f.StartDate,
		To:       f.EndDate,
		Location: loc,
		Page:     page,
		Limit:    limit,
	})
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.With("", map[string]any{"obj": payments, "pagination": pagination})
}

type CustomerFilters struct {
	// Client is a client's panel email, to list only the payments for it.
	Client string `json:"client"`
}

// Show lists one customer's payments, by customer ID or by email.
func Show(r *web.Request) *web.Response {
	f, err := r.Query[CustomerFilters]()
	if err != nil {
		return reply.Error(r, err)
	}

	payments, err := actions.CustomerPayments(r, r.PathValue("customer"), f.Client)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(payments)
}

type PaymentForm struct {
	CustomerID  string               `json:"customerId"`
	InboundID   int64                `json:"inboundId"`
	AmountPaid  float64              `json:"amountPaid"`
	Currency    string               `json:"currency" transform:"uppercase"`
	Status      models.PaymentStatus `json:"status"`
	PaymentDate *time.Time           `json:"paymentDate"`
	CycleStart  *time.Time           `json:"cycleStart"`
	CycleEnd    *time.Time           `json:"cycleEnd"`
	QuotaGB     *float64             `json:"quotaGB"`
	Notes       string               `json:"notes"`
	PresetID    string               `json:"presetId"`
	ClientEmail string               `json:"clientEmail"`
}

func (f *PaymentForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.CustomerID, rule.Required),
		rule.Field(&f.InboundID, rule.Min(int64(0))),
		rule.Field(&f.AmountPaid, rule.Min(0.0)),
		rule.Field(&f.Currency, rule.Size(3), rule.Alpha),
		rule.Field(&f.Status, rule.In(statuses...)),
		rule.Field(&f.QuotaGB, rule.Min(0.0)),
		rule.Field(&f.Notes, rule.Max(1000)),
		rule.Field(&f.ClientEmail, rule.Max(100)),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[PaymentForm]()
	if err != nil {
		return reply.Error(r, err)
	}

	payment, err := actions.RecordPayment(r, actions.NewPayment{
		CustomerID:  form.CustomerID,
		InboundID:   form.InboundID,
		AmountPaid:  form.AmountPaid,
		Currency:    form.Currency,
		Status:      form.Status,
		PaymentDate: form.PaymentDate,
		CycleStart:  form.CycleStart,
		CycleEnd:    form.CycleEnd,
		QuotaGB:     form.QuotaGB,
		Notes:       form.Notes,
		PresetID:    form.PresetID,
		ClientEmail: form.ClientEmail,
	})
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Payment recorded.", payment)
}

type EditPayment struct {
	AmountPaid  validation.Sometimes[float64]              `json:"amountPaid"`
	Status      validation.Sometimes[models.PaymentStatus] `json:"status"`
	Notes       validation.Sometimes[*string]              `json:"notes"`
	PaymentDate validation.Sometimes[*time.Time]           `json:"paymentDate"`
	CycleEnd    validation.Sometimes[*time.Time]           `json:"cycleEnd"`
}

func (f *EditPayment) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.AmountPaid, rule.Required, rule.Min(0.0)),
		rule.Field(&f.Status, rule.Required, rule.In(statuses...)),
		rule.Field(&f.Notes, rule.Max(1000)),
	)
}

func Update(r *web.Request) *web.Response {
	payment, err := model.Find[models.Payment](r, r.PathValue("payment"))
	if err != nil {
		return reply.Error(r, err)
	}
	form, err := r.Validate[EditPayment]()
	if err != nil {
		return reply.Error(r, err)
	}

	values := db.Values{
		"amount_paid":  form.AmountPaid,
		"status":       form.Status,
		"notes":        form.Notes,
		"payment_date": form.PaymentDate,
		"cycle_end":    form.CycleEnd,
	}
	if status, ok := form.Status.Get(); ok && status == models.PaymentPaid && !form.PaymentDate.Present && payment.PaymentDate == nil {
		values["payment_date"] = date.Now(r)
	}

	if err := model.Update(r, &payment, values); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Payment updated.", payment)
}

func Destroy(r *web.Request) *web.Response {
	payment, err := model.Find[models.Payment](r, r.PathValue("payment"))
	if err != nil {
		return reply.Error(r, err)
	}
	if err := model.Delete(r, &payment); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Payment deleted.", nil)
}
