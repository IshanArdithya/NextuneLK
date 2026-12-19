// Package clientcycles starts a client's next billing cycle.
package clientcycles

import (
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/handlers/clients"
	"app/models"
	"app/reply"
)

type ResetCycle struct {
	Email                  string                      `json:"email"`
	InboundID              int64                       `json:"inboundId"`
	TotalGB                float64                     `json:"totalGB"`
	ExpiryTime             validation.Sometimes[int64] `json:"expiryTime"`
	StartAfterFirstUseDays validation.Sometimes[int64] `json:"startAfterFirstUseDays"`
	Payment                clients.PaymentInput        `json:"payment"`
}

func (f *ResetCycle) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Email, rule.Required, rule.Max(100)),
		rule.Field(&f.InboundID, rule.Min(int64(0))),
		rule.Field(&f.TotalGB, rule.Min(0.0)),
		rule.Field(&f.ExpiryTime, rule.Min(int64(0))),
		rule.Field(&f.StartAfterFirstUseDays, rule.Min(int64(0)), rule.Max(int64(3650))),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[ResetCycle]()
	if err != nil {
		return reply.Error(r, err)
	}

	reset := actions.CycleReset{
		Email:     form.Email,
		InboundID: form.InboundID,
		Payment:   actions.PaymentInput{AmountPaid: form.Payment.AmountPaid, Paid: form.Payment.Paid, Notes: form.Payment.Notes, PresetID: form.Payment.PresetID},
	}
	if form.ExpiryTime.Present || form.StartAfterFirstUseDays.Present || form.TotalGB > 0 {
		reset.Plan = &actions.Plan{TotalGB: form.TotalGB, ExpiryTime: form.ExpiryTime.Value, StartAfterFirstUseDays: form.StartAfterFirstUseDays.Value}
	}

	payment, err := actions.ResetCycle(r, reset)
	if err != nil {
		return reply.Error(r, err)
	}

	msg := "Cycle reset. A new unpaid invoice was created."
	if payment.Status == models.PaymentPaid {
		msg = "Cycle reset. A paid invoice was created."
	}

	return reply.With(msg, map[string]any{"obj": payment, "paymentId": payment.ID})
}
