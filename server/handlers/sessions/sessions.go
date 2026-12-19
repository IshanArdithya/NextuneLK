// Package sessions logs admins in and out of the dashboard.
package sessions

import (
	"errors"
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/accounts"
	"app/models"
	"app/reply"
)

type Login struct {
	Email    string `json:"email" transform:"lowercase"`
	Password string `json:"password"`
	Remember bool   `json:"remember"`
}

func (f *Login) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Email, rule.Required, rule.Email, rule.Max(255)),
		rule.Field(&f.Password, rule.Required, rule.Max(1024)),
	)
}

func Show(r *web.Request) *web.Response {
	user := models.CurrentUser(r)
	if user == nil {
		return reply.Fail(http.StatusUnauthorized, "You're not signed in.", "UNAUTHENTICATED")
	}

	return reply.OK(map[string]any{"user": user})
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[Login]()
	if err != nil {
		return reply.Error(r, err)
	}

	user, err := accounts.Login(r, form.Email, form.Password, form.Remember)
	if errors.Is(err, accounts.ErrInvalidCredentials) {
		return reply.Fail(http.StatusUnauthorized, "Invalid email or password.", "INVALID_CREDENTIALS")
	}
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Signed in.", map[string]any{"user": user})
}

func Destroy(r *web.Request) *web.Response {
	if err := auth.Logout(r); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Signed out.", nil)
}
