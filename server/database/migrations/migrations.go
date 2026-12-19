package migrations

import "go.laravel.com/db"

var All = []db.Migration{
	{Name: "0001_01_01_000000_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000001_create_cache_table", Run: createCacheTable},
	{Name: "2026_12_05_000000_create_billing_tables", Run: createBillingTables},
	{Name: "2026_12_05_000001_import_better_auth_admins", Run: importBetterAuthAdmins},
	{Name: "2026_12_18_000000_create_guide_tables", Run: createGuideTables},
	{Name: "2026_12_19_000000_create_client_links_table", Run: createClientLinksTable},
	{Name: "2026_12_19_000001_add_client_link_fingerprints", Run: addClientLinkFingerprints},
}
