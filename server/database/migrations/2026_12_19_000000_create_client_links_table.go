package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// createClientLinksTable adds one link row per panel client, keyed by the
// panel's record ID, and ties payments to it. The services table and its rows
// stay as they are; the first sync copies their customers over.
func createClientLinksTable(ctx context.Context) error {
	err := schema.Create(ctx, "client_links", func(table *schema.Blueprint) {
		table.Text("id").Primary()
		table.BigInteger("panel_client_id").Unique()
		table.Text("panel_email").Index()
		table.Text("customer_id").Nullable().Index()
		table.Timestamps()

		table.Foreign("customer_id").References("customers", "id").NullOnDelete().CascadeOnUpdate()
	})
	if err != nil {
		return err
	}

	return schema.Alter(ctx, "payments", func(table *schema.Blueprint) {
		table.Text("client_link_id").Nullable().Index()
		table.Text("client_email").Nullable()

		table.Foreign("client_link_id").References("client_links", "id").NullOnDelete().CascadeOnUpdate()
	})
}
