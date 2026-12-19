// Package guideorders reorders the setup guides: the devices, or the apps of
// one device.
package guideorders

import (
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/models"
	"app/reply"
)

// Order is either {devices: [...ids]} or {deviceId, apps: [...ids]}, listing
// every id once in the new order.
type Order struct {
	Devices  []string `json:"devices"`
	DeviceID *string  `json:"deviceId"`
	Apps     []string `json:"apps"`
}

func (f *Order) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Devices, rule.When(f.DeviceID == nil, rule.Present), rule.Max(200), rule.Each(rule.Required)),
		rule.Field(&f.Apps, rule.When(f.DeviceID != nil, rule.Present), rule.Max(200), rule.Each(rule.Required)),
	)
}

func Update(r *web.Request) *web.Response {
	form, err := r.Validate[Order]()
	if err != nil {
		return reply.Error(r, err)
	}

	if form.DeviceID == nil {
		err = actions.ReorderGuideDevices(r, form.Devices)
	} else {
		err = reorderApps(r, *form.DeviceID, form.Apps)
	}
	if err != nil {
		return reply.Error(r, err)
	}

	guides, err := actions.LoadGuides(r, true)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Order saved.", guides)
}

func reorderApps(r *web.Request, deviceID string, apps []string) error {
	device, err := model.Find[models.GuideDevice](r, deviceID)
	if err != nil {
		return err
	}

	return actions.ReorderGuideApps(r, &device, apps)
}
