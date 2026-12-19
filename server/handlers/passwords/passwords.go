// Package passwords changes the signed-in admin's password.
package passwords

import (
	"go.laravel.com/auth"
	"go.laravel.com/hash"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/reply"
)

type ChangePassword struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

func (f *ChangePassword) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.CurrentPassword, rule.Required, auth.CurrentPassword),
		rule.Field(&f.NewPassword, rule.Required, rule.Password.Min(10).Letters().Numbers(), hash.Password, rule.Different(&f.CurrentPassword)),
	)
}

func Update(r *web.Request) *web.Response {
	form, err := r.Validate[ChangePassword]()
	if err != nil {
		return reply.Error(r, err)
	}

	if err := auth.UpdatePassword(r, form.NewPassword); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Password changed. Other devices have been signed out.", nil)
}
