// Package clients adds, edits and removes clients on the 3x-ui panel.
package clients

import (
	"crypto/rand"
	"strings"

	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/reply"
)

var flows = []string{"", "xtls-rprx-vision", "xtls-rprx-vision-udp443"}

type CustomerInput struct {
	Action string `json:"action"`
	ID     string `json:"id"`
	Name   string `json:"name"`
	Email  string `json:"email" transform:"lowercase"`
}

func (f *CustomerInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Action, rule.In("link", "create", "skip")),
		rule.Field(&f.ID, rule.When(f.Action == "link" && f.Name == "" && f.Email == "", rule.Required)),
		rule.Field(&f.Name, rule.Max(255)),
		rule.Field(&f.Email, rule.Email, rule.Max(255)),
	)
}

func (f CustomerInput) choice() actions.CustomerChoice {
	return actions.CustomerChoice{Action: f.Action, ID: f.ID, Name: f.Name, Email: f.Email}
}

type PaymentInput struct {
	AmountPaid float64 `json:"amountPaid"`
	Paid       bool    `json:"paid"`
	Notes      string  `json:"notes"`
	PresetID   string  `json:"presetId"`
}

func (f *PaymentInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.AmountPaid, rule.Min(0.0)),
		rule.Field(&f.Notes, rule.Max(1000)),
	)
}

func (f PaymentInput) input() actions.PaymentInput {
	return actions.PaymentInput{AmountPaid: f.AmountPaid, Paid: f.Paid, Notes: f.Notes, PresetID: f.PresetID}
}

type AddClient struct {
	Email                  string        `json:"email"`
	InboundIDs             []int64       `json:"inboundIds"`
	Enable                 *bool         `json:"enable"`
	LimitIP                int64         `json:"limitIp"`
	Flow                   string        `json:"flow"`
	Comment                string        `json:"comment"`
	TgID                   int64         `json:"tgId"`
	TotalGB                float64       `json:"totalGB"`
	ExpiryTime             int64         `json:"expiryTime"`
	StartAfterFirstUseDays int64         `json:"startAfterFirstUseDays"`
	Customer               CustomerInput `json:"customer"`
	Payment                PaymentInput  `json:"payment"`
}

func (f *AddClient) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Email, rule.Max(100), rule.Regex(`^[^\s/]+$`)),
		rule.Field(&f.InboundIDs, rule.Required, rule.Min(1), rule.Each(rule.Required, rule.Min(int64(1)), rule.Distinct)),
		rule.Field(&f.LimitIP, rule.Min(int64(0))),
		rule.Field(&f.Flow, rule.In(flows...)),
		rule.Field(&f.Comment, rule.Max(500)),
		rule.Field(&f.TotalGB, rule.Min(0.0)),
		rule.Field(&f.ExpiryTime, rule.Min(int64(0))),
		rule.Field(&f.StartAfterFirstUseDays, rule.Min(int64(0)), rule.Max(int64(3650))),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[AddClient]()
	if err != nil {
		return reply.Error(r, err)
	}

	email := strings.TrimSpace(form.Email)
	if email == "" {
		email = strings.ToLower(rand.Text()[:10])
	}
	enable := form.Enable == nil || *form.Enable

	added, err := actions.AddClient(r, actions.NewClient{
		Email:      email,
		InboundIDs: form.InboundIDs,
		Enable:     enable,
		LimitIP:    form.LimitIP,
		Flow:       form.Flow,
		Comment:    form.Comment,
		TgID:       form.TgID,
		Plan:       actions.Plan{TotalGB: form.TotalGB, ExpiryTime: form.ExpiryTime, StartAfterFirstUseDays: form.StartAfterFirstUseDays},
		Customer:   form.Customer.choice(),
		Payment:    form.Payment.input(),
	})
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Client "+email+" added.", added)
}

// EditClient carries only the fields the dashboard changed; the rest of the
// client stays as the panel has it.
type EditClient struct {
	Email                  string                        `json:"email"`
	NewEmail               validation.Sometimes[string]  `json:"newEmail"`
	Enable                 validation.Sometimes[bool]    `json:"enable"`
	LimitIP                validation.Sometimes[int64]   `json:"limitIp"`
	Flow                   validation.Sometimes[string]  `json:"flow"`
	Comment                validation.Sometimes[string]  `json:"comment"`
	TgID                   validation.Sometimes[int64]   `json:"tgId"`
	SubID                  validation.Sometimes[string]  `json:"subId"`
	TotalGB                validation.Sometimes[float64] `json:"totalGB"`
	ExpiryTime             validation.Sometimes[int64]   `json:"expiryTime"`
	StartAfterFirstUseDays validation.Sometimes[int64]   `json:"startAfterFirstUseDays"`
}

func (f *EditClient) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Email, rule.Required, rule.Max(100)),
		rule.Field(&f.NewEmail, rule.Required, rule.Max(100), rule.Regex(`^[^\s/]+$`)),
		rule.Field(&f.LimitIP, rule.Min(int64(0))),
		rule.Field(&f.Flow, rule.In(flows...)),
		rule.Field(&f.Comment, rule.Max(500)),
		rule.Field(&f.SubID, rule.Max(64), rule.Regex(`^[A-Za-z0-9_-]+$`)),
		rule.Field(&f.TotalGB, rule.Min(0.0)),
		rule.Field(&f.ExpiryTime, rule.Min(int64(0))),
		rule.Field(&f.StartAfterFirstUseDays, rule.Min(int64(0)), rule.Max(int64(3650))),
	)
}

func Update(r *web.Request) *web.Response {
	form, err := r.Validate[EditClient]()
	if err != nil {
		return reply.Error(r, err)
	}

	changes := actions.ClientChanges{
		Email:   present(form.NewEmail),
		Enable:  present(form.Enable),
		LimitIP: present(form.LimitIP),
		Flow:    present(form.Flow),
		Comment: present(form.Comment),
		TgID:    present(form.TgID),
		SubID:   present(form.SubID),
		TotalGB: present(form.TotalGB),
	}
	if form.ExpiryTime.Present || form.StartAfterFirstUseDays.Present {
		changes.Expiry = &actions.Plan{ExpiryTime: form.ExpiryTime.Value, StartAfterFirstUseDays: form.StartAfterFirstUseDays.Value}
	}

	if err := actions.UpdateClient(r, form.Email, changes); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Client updated.", nil)
}

type DeleteClient struct {
	Email string `json:"email"`
}

func (f *DeleteClient) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Email, rule.Required, rule.Max(100)))
}

func Destroy(r *web.Request) *web.Response {
	form, err := r.Validate[DeleteClient]()
	if err != nil {
		return reply.Error(r, err)
	}

	if err := actions.DeleteClient(r, form.Email); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Client "+form.Email+" deleted.", nil)
}

func present[T any](field validation.Sometimes[T]) *T {
	if value, ok := field.Get(); ok {
		return &value
	}

	return nil
}
