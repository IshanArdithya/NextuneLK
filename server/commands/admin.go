package commands

import (
	"context"
	"flag"
	"os"
	"strings"

	"go.laravel.com/console"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/model"

	"app/models"
)

// CreateAdmin makes the first dashboard admin from DEFAULT_ADMIN_EMAIL and
// DEFAULT_ADMIN_PASSWORD. The admin must replace both on first sign-in, and
// the command does nothing once any admin exists, so it's safe on every deploy.
type CreateAdmin struct {
	name string
}

func (*CreateAdmin) Name() string        { return "admin:create" }
func (*CreateAdmin) Description() string { return "Create the first dashboard admin if there is none" }

func (a *CreateAdmin) Flags(flags *flag.FlagSet) {
	flags.StringVar(&a.name, "name", "Admin", "the admin's display name")
}

func (a *CreateAdmin) Run(ctx context.Context, c *console.Console) error {
	exists, err := model.Query[models.User]().Exists(ctx)
	if err != nil {
		return err
	}
	if exists {
		c.Info("An admin already exists; nothing to do.")

		return nil
	}

	email := strings.ToLower(strings.TrimSpace(os.Getenv("DEFAULT_ADMIN_EMAIL")))
	password := os.Getenv("DEFAULT_ADMIN_PASSWORD")
	if email == "" || password == "" {
		c.Error("Set DEFAULT_ADMIN_EMAIL and DEFAULT_ADMIN_PASSWORD to create the first admin.")

		return nil
	}

	hashed, err := hash.Make(ctx, password)
	if err != nil {
		return err
	}
	user := models.User{Name: a.name, Email: email, Password: hashed, NeedsPasswordChange: true}
	if err := model.Create(ctx, &user); err != nil {
		if db.IsUniqueViolation(err) {
			return nil
		}

		return err
	}

	c.Infof("Created admin %s. They'll be asked to set their own email and password on first sign-in.", email)

	return nil
}
