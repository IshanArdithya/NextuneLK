// Package guidedevices manages the devices the setup guides cover.
package guidedevices

import (
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/models"
	"app/reply"
	"app/rules"
)

type DeviceForm struct {
	Slug      string  `json:"slug"`
	Name      string  `json:"name"`
	Short     *string `json:"short"`
	Published bool    `json:"published"`
}

func (f *DeviceForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Slug, rule.Bail, rule.Required, rule.Max(40), rules.Slug, uniqueSlug(nil)),
		rule.Field(&f.Name, rule.Required, rule.Max(60)),
		rule.Field(&f.Short, rule.Max(120)),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[DeviceForm]()
	if err != nil {
		return reply.Error(r, err)
	}

	device := models.GuideDevice{Slug: form.Slug, Name: form.Name, Short: text(form.Short), Published: form.Published}
	if err := actions.AddGuideDevice(r, &device); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Device added.", device)
}

// EditDevice carries only the fields the editor changed.
type EditDevice struct {
	Slug      validation.Sometimes[string]  `json:"slug"`
	Name      validation.Sometimes[string]  `json:"name"`
	Short     validation.Sometimes[*string] `json:"short"`
	Published validation.Sometimes[bool]    `json:"published"`
	ignore    *models.GuideDevice
}

func (f *EditDevice) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Slug, rule.Bail, rule.Required, rule.Max(40), rules.Slug, uniqueSlug(f.ignore)),
		rule.Field(&f.Name, rule.Required, rule.Max(60)),
		rule.Field(&f.Short, rule.Max(120)),
	)
}

func Update(r *web.Request) *web.Response {
	device, err := model.Find[models.GuideDevice](r, r.PathValue("device"))
	if err != nil {
		return reply.Error(r, err)
	}
	form := EditDevice{ignore: &device}
	if err := r.ValidateInto(&form); err != nil {
		return reply.Error(r, err)
	}

	values := db.Values{"slug": form.Slug, "name": form.Name, "published": form.Published}
	if short, ok := form.Short.Get(); ok {
		values["short"] = text(short)
	}
	if err := model.Update(r, &device, values); err != nil {
		return reply.Error(r, err)
	}
	if err := actions.LoadGuideApps(r, &device); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Device saved.", device)
}

// Destroy deletes a device; its apps go with it.
func Destroy(r *web.Request) *web.Response {
	device, err := model.Find[models.GuideDevice](r, r.PathValue("device"))
	if err != nil {
		return reply.Error(r, err)
	}
	if err := model.Delete(r, &device); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Device deleted.", nil)
}

func uniqueSlug(ignore *models.GuideDevice) validation.Rule {
	return model.Unique[models.GuideDevice]("slug").Ignore(ignore).Message("Another device already uses this slug.")
}

func text(value *string) string {
	if value == nil {
		return ""
	}

	return *value
}
