// Package presets manages the plan presets offered when adding a client.
package presets

import (
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
	"app/reply"
)

// Index lists the active presets, cheapest first, for the add-client form.
func Index(r *web.Request) *web.Response {
	presets, err := model.Query[models.Preset]().WhereEq("is_active", true).OrderBy("amount").Get(r)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(presets)
}

// All lists every preset, newest first, for managing them.
func All(r *web.Request) *web.Response {
	presets, err := model.Query[models.Preset]().OrderByDesc("created_at").Get(r)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.OK(presets)
}

type PresetForm struct {
	Name     string  `json:"name"`
	QuotaGB  float64 `json:"quotaGB"`
	Days     int64   `json:"days"`
	Amount   float64 `json:"amount"`
	Currency string  `json:"currency" transform:"uppercase"`
	IsActive *bool   `json:"isActive"`
}

func (f *PresetForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Min(2), rule.Max(100)),
		rule.Field(&f.QuotaGB, rule.Min(0.0)),
		rule.Field(&f.Days, rule.Required, rule.Min(int64(1)), rule.Max(int64(3650))),
		rule.Field(&f.Amount, rule.Min(0.0)),
		rule.Field(&f.Currency, rule.Size(3), rule.Alpha),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[PresetForm]()
	if err != nil {
		return reply.Error(r, err)
	}

	preset := models.Preset{Name: form.Name, QuotaGB: form.QuotaGB, Days: form.Days, Amount: form.Amount, Currency: form.Currency, IsActive: form.IsActive}
	if err := model.Create(r, &preset); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Preset created.", preset)
}

type EditPreset struct {
	Name     validation.Sometimes[string]  `json:"name"`
	QuotaGB  validation.Sometimes[float64] `json:"quotaGB"`
	Days     validation.Sometimes[int64]   `json:"days"`
	Amount   validation.Sometimes[float64] `json:"amount"`
	Currency validation.Sometimes[string]  `json:"currency" transform:"uppercase"`
	IsActive validation.Sometimes[bool]    `json:"isActive"`
}

func (f *EditPreset) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Min(2), rule.Max(100)),
		rule.Field(&f.QuotaGB, rule.Min(0.0)),
		rule.Field(&f.Days, rule.Required, rule.Min(int64(1)), rule.Max(int64(3650))),
		rule.Field(&f.Amount, rule.Min(0.0)),
		rule.Field(&f.Currency, rule.Required, rule.Size(3), rule.Alpha),
	)
}

func Update(r *web.Request) *web.Response {
	preset, err := model.Find[models.Preset](r, r.PathValue("preset"))
	if err != nil {
		return reply.Error(r, err)
	}
	form, err := r.Validate[EditPreset]()
	if err != nil {
		return reply.Error(r, err)
	}

	err = model.Update(r, &preset, db.Values{
		"name":      form.Name,
		"quota_gb":  form.QuotaGB,
		"days":      form.Days,
		"amount":    form.Amount,
		"currency":  form.Currency,
		"is_active": form.IsActive,
	})
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Preset updated.", preset)
}

// Destroy deletes a preset; payments made with it keep their amounts and
// quota but lose the link to it.
func Destroy(r *web.Request) *web.Response {
	preset, err := model.Find[models.Preset](r, r.PathValue("preset"))
	if err != nil {
		return reply.Error(r, err)
	}
	if err := model.Delete(r, &preset); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Preset deleted.", nil)
}
