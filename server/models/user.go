package models

import (
	"context"
	"time"

	"go.laravel.com/auth"
)

type User struct {
	ID                  int64     `json:"id"`
	Name                string    `json:"name"`
	Email               string    `json:"email"`
	Password            string    `json:"-"`
	RememberToken       *string   `json:"-"`
	NeedsPasswordChange bool      `json:"needsPasswordChange"`
	CreatedAt           time.Time `json:"createdAt"`
	UpdatedAt           time.Time `json:"updatedAt"`
}

func CurrentUser(ctx context.Context) *User {
	return auth.User[User](ctx)
}
