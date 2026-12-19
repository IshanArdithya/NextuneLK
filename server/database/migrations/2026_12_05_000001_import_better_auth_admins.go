package migrations

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/schema"
)

// importBetterAuthAdmins copies the admins of the old Node backend into users.
// Their scrypt password hashes come along; the first successful login checks
// the old hash and replaces it with a bcrypt one, so nobody has to reset.
func importBetterAuthAdmins(ctx context.Context) error {
	for _, table := range []string{"user", "account"} {
		exists, err := schema.HasTable(ctx, table)
		if err != nil || !exists {
			return err
		}
	}

	_, err := db.Exec(ctx, `
		insert into users (name, email, password, needs_password_change, created_at, updated_at)
		select u.name, lower(u.email), a.password, u.needs_password_change, u.created_at, now()
		from "user" u
		join account a on a.user_id = u.id and a.provider_id = 'credential'
		where a.password is not null
		on conflict (email) do nothing`)

	return err
}
