// Package guideapps manages the apps of each setup guide device.
package guideapps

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

// AppForm is a whole app: creating one and editing one both send every field.
type AppForm struct {
	DeviceID     string                 `json:"deviceId"`
	Slug         string                 `json:"slug"`
	Name         string                 `json:"name"`
	Summary      string                 `json:"summary"`
	Recommended  bool                   `json:"recommended"`
	Published    bool                   `json:"published"`
	Logo         *string                `json:"logo"`
	Note         *string                `json:"note"`
	Downloads    []models.GuideDownload `json:"downloads"`
	InstallSteps []models.GuideStep     `json:"installSteps"`
	ConnectSteps []models.GuideStep     `json:"connectSteps"`
	Problems     []models.GuideProblem  `json:"problems"`
	ignore       *models.GuideApp
}

func (f *AppForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.DeviceID, rule.Bail, rule.Required, model.Exists[models.GuideDevice]().Message("That device no longer exists.")),
		rule.Field(&f.Slug, rule.Bail, rule.Required, rule.Max(40), rules.Slug,
			model.Unique[models.GuideApp]("slug").Where("device_id", f.DeviceID).Ignore(f.ignore).Message("Another app on this device already uses this slug.")),
		rule.Field(&f.Name, rule.Required, rule.Max(60)),
		rule.Field(&f.Summary, rule.Required, rule.Max(300)),
		rule.Field(&f.Logo, rule.Max(500), rules.SiteURL{}),
		rule.Field(&f.Note, rule.Max(500)),
		rule.Field(&f.Downloads, rule.Max(10)),
		rule.Field(&f.InstallSteps, rule.Max(30)),
		rule.Field(&f.ConnectSteps, rule.Max(30)),
		rule.Field(&f.Problems, rule.Max(30)),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[AppForm]()
	if err != nil {
		return reply.Error(r, err)
	}

	var app models.GuideApp
	fill(&app, form)
	if err := actions.AddGuideApp(r, &app); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("App added.", app)
}

func Update(r *web.Request) *web.Response {
	app, err := model.Find[models.GuideApp](r, r.PathValue("app"))
	if err != nil {
		return reply.Error(r, err)
	}
	form := AppForm{ignore: &app}
	if err := r.ValidateInto(&form); err != nil {
		return reply.Error(r, err)
	}

	previousDeviceID := app.DeviceID
	fill(&app, form)
	if err := actions.SaveGuideApp(r, &app, previousDeviceID); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("App saved.", app)
}

func Destroy(r *web.Request) *web.Response {
	app, err := model.Find[models.GuideApp](r, r.PathValue("app"))
	if err != nil {
		return reply.Error(r, err)
	}
	if err := actions.RemoveGuideApp(r, &app); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("App deleted.", nil)
}

func fill(app *models.GuideApp, form AppForm) {
	app.DeviceID = form.DeviceID
	app.Slug = form.Slug
	app.Name = form.Name
	app.Summary = form.Summary
	app.Recommended = form.Recommended
	app.Published = form.Published
	app.Logo = form.Logo
	app.Note = form.Note
	app.Downloads = db.NewJSON(list(form.Downloads))
	app.InstallSteps = db.NewJSON(list(form.InstallSteps))
	app.ConnectSteps = db.NewJSON(list(form.ConnectSteps))
	app.Problems = db.NewJSON(list(form.Problems))
}

// list keeps a list the request left out as [] rather than null.
func list[T any](items []T) []T {
	if items == nil {
		return []T{}
	}

	return items
}
