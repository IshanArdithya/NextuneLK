package migrations

import (
	"context"
	"fmt"

	"go.laravel.com/db"
	"go.laravel.com/schema"
)

// createBillingTables creates the billing tables on a fresh database and leaves
// the ones a Prisma-era install already has, with their rows, as they are.
func createBillingTables(ctx context.Context) error {
	tables := []struct {
		name   string
		define func(*schema.Blueprint)
	}{
		{"presets", func(table *schema.Blueprint) {
			table.Text("id").Primary()
			table.Text("name")
			table.Double("quota_gb")
			table.Integer("days")
			table.Double("amount")
			table.Text("currency").Default("LKR")
			table.Boolean("is_active").Default(true)
			table.Timestamps()
		}},
		{"customers", func(table *schema.Blueprint) {
			table.Text("id").Primary()
			table.Text("email").Nullable().Unique()
			table.Text("name").Nullable()
			table.Text("notes").Nullable()
			table.Text("status").Default("ACTIVE").Index()
			table.Timestamps()
		}},
		{"services", func(table *schema.Blueprint) {
			table.Text("id").Primary()
			table.Text("xui_id")
			table.Text("xui_email")
			table.Integer("inbound_id").Index()
			table.Text("customer_id").Nullable().Index()
			table.Text("status").Default("ACTIVE").Index()
			table.Timestamps()

			table.Unique("inbound_id", "xui_id")
			table.Foreign("customer_id").References("customers", "id").NullOnDelete().CascadeOnUpdate()
		}},
		{"payments", func(table *schema.Blueprint) {
			table.Text("id").Primary()
			table.Text("customer_id").Nullable().Index()
			table.Text("customer_email").Nullable().Index()
			table.Text("customer_name").Nullable()
			table.Integer("inbound_id").Index()
			table.Double("quota_gb").Nullable()
			table.Double("amount_paid").Default(0)
			table.Text("currency").Default("LKR")
			table.Timestamp("payment_date").Nullable()
			table.Text("status").Default("UNPAID").Index()
			table.Timestamp("cycle_start").Nullable()
			table.Timestamp("cycle_end").Nullable()
			table.Boolean("is_new_client").Default(true)
			table.Text("notes").Nullable()
			table.Text("preset_id").Nullable().Index()
			table.Timestamps()

			table.Foreign("customer_id").References("customers", "id").NullOnDelete().CascadeOnUpdate()
			table.Foreign("preset_id").References("presets", "id").NullOnDelete().CascadeOnUpdate()
		}},
	}

	for _, t := range tables {
		exists, err := schema.HasTable(ctx, t.name)
		if err != nil {
			return err
		}
		if exists {
			continue
		}
		if err := schema.Create(ctx, t.name, t.define); err != nil {
			return fmt.Errorf("create %s: %w", t.name, err)
		}
	}

	return statusColumnsToText(ctx)
}

// statusColumnsToText turns Prisma's Postgres enum columns into text columns
// guarded by check constraints, so new statuses need no enum migrations.
func statusColumnsToText(ctx context.Context) error {
	columns := []struct {
		table, fallback string
		allowed         string
	}{
		{"customers", "ACTIVE", "'ACTIVE','SUSPENDED','ARCHIVED'"},
		{"services", "ACTIVE", "'ACTIVE','DISABLED'"},
		{"payments", "UNPAID", "'PAID','UNPAID','REFUNDED'"},
	}

	for _, c := range columns {
		kind, err := db.SelectOne[string](ctx, `select data_type from information_schema.columns where table_schema = current_schema() and table_name = ? and column_name = 'status'`, c.table)
		if err != nil {
			return fmt.Errorf("inspect %s.status: %w", c.table, err)
		}

		if kind == "USER-DEFINED" {
			statements := []string{
				fmt.Sprintf(`alter table %q alter column "status" drop default`, c.table),
				fmt.Sprintf(`alter table %q alter column "status" type text using "status"::text`, c.table),
				fmt.Sprintf(`alter table %q alter column "status" set default '%s'`, c.table, c.fallback),
			}
			for _, statement := range statements {
				if _, err := db.Exec(ctx, statement); err != nil {
					return fmt.Errorf("convert %s.status to text: %w", c.table, err)
				}
			}
		}

		constraint := c.table + "_status_check"
		if _, err := db.Exec(ctx, fmt.Sprintf(`alter table %q drop constraint if exists %q`, c.table, constraint)); err != nil {
			return err
		}
		if _, err := db.Exec(ctx, fmt.Sprintf(`alter table %q add constraint %q check ("status" in (%s))`, c.table, constraint, c.allowed)); err != nil {
			return fmt.Errorf("constrain %s.status: %w", c.table, err)
		}
	}

	for _, enum := range []string{"CustomerStatus", "ServiceStatus", "PaymentStatus"} {
		if _, err := db.Exec(ctx, fmt.Sprintf(`drop type if exists %q`, enum)); err != nil {
			return fmt.Errorf("drop enum %s: %w", enum, err)
		}
	}

	return nil
}
