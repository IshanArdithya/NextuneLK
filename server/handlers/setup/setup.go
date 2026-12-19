// Package setup lets the seeded admin replace the default email and password.
package setup

import (
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
	"app/reply"
)

type FinishSetup struct {
	NewEmail    string `json:"newEmail" transform:"lowercase"`
	NewPassword string `json:"newPassword"`
	user        *models.User
}

func (f *FinishSetup) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.NewEmail, rule.Required, rule.Email, rule.Max(255), model.Unique[models.User]("email").Ignore(f.user)),
		rule.Field(&f.NewPassword, rule.Required, rule.Password.Min(10).Letters().Numbers(), hash.Password),
	)
}

func Store(r *web.Request) *web.Response {
	user := models.CurrentUser(r)
	if !user.NeedsPasswordChange {
		return reply.Fail(http.StatusForbidden, "Setup is already complete.", "SETUP_ALREADY_COMPLETED")
	}

	form := FinishSetup{user: user}
	if err := r.ValidateInto(&form); err != nil {
		return reply.Error(r, err)
	}

	if err := auth.UpdatePassword(r, form.NewPassword); err != nil {
		return reply.Error(r, err)
	}
	if err := model.Update(r, user, db.Values{"email": form.NewEmail, "needs_password_change": false}); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Setup complete.", map[string]any{"user": user})
}
