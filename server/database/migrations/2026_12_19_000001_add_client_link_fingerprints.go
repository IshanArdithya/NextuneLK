package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addClientLinkFingerprints keeps each link's subscription ID and a hash of
// its credential, so a sync can tell a renamed client from a new client the
// panel gave a deleted client's record ID (SQLite reuses the highest one).
func addClientLinkFingerprints(ctx context.Context) error {
	return schema.Alter(ctx, "client_links", func(table *schema.Blueprint) {
		table.Text("panel_sub_id").Default("")
		table.Text("panel_credential").Default("")
	})
}
