package actions

import (
	"cmp"
	"context"
	"encoding/json/jsontext"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/models"
	"app/xui"
)

// LegacyReport is what copying the customers of the old services rows onto
// the client links found.
type LegacyReport struct {
	// MatchedByCredential and MatchedByName count the panel clients that got
	// their customer from a services row with the same credential, or (when
	// none had it) the same name.
	MatchedByCredential int `json:"matchedByCredential"`
	MatchedByName       int `json:"matchedByName"`
	// Conflicts are clients whose old rows named several customers; their
	// links were left without one.
	Conflicts []LegacyConflict `json:"conflicts"`
	// MissingClients are linked rows whose client is no longer on the panel.
	MissingClients []LegacyMissing `json:"missingClients"`
	// PaymentsLinked were tied to their customer's only client;
	// PaymentsLeftOnCustomer belong to customers with several clients.
	PaymentsLinked         int       `json:"paymentsLinked"`
	PaymentsLeftOnCustomer int       `json:"paymentsLeftOnCustomer"`
	RanAt                  time.Time `json:"ranAt"`
}

type LegacyConflict struct {
	Client    string           `json:"client"`
	Customers []LegacyCustomer `json:"customers"`
}

type LegacyMissing struct {
	Client   string         `json:"client"`
	Customer LegacyCustomer `json:"customer"`
}

type LegacyCustomer struct {
	ID   string  `json:"id"`
	Name *string `json:"name"`
}

// CopyLegacyLinks copies the customers of the old services rows onto the
// links of the panel's clients and ties each payment of a customer who has
// a single client to that client. A link that already has a customer keeps
// it. A dry run reports what would happen and writes nothing; a real run is
// a full link sync followed by the copy, and records the report and that the
// copy ran.
func CopyLegacyLinks(ctx context.Context, clients []xui.ClientRecord, dryRun bool) (LegacyReport, error) {
	if len(identified(clients)) == 0 {
		return LegacyReport{}, web.Errorf(http.StatusUnprocessableEntity, "The panel listed no clients, so nothing was copied.")
	}

	if dryRun {
		return previewLegacyCopy(ctx, clients)
	}

	return db.TransactionValue(ctx, func(ctx context.Context) (LegacyReport, error) {
		if _, err := reconcileLinks(ctx, clients); err != nil {
			return LegacyReport{}, err
		}

		return applyLegacyCopy(ctx, clients)
	})
}

// LegacyLinksCopied reports whether the old services links were copied.
func LegacyLinksCopied(ctx context.Context) (bool, error) {
	return model.Query[models.Setting]().WhereEq("id", models.SettingLegacyLinksCopied).Exists(ctx)
}

// LegacyLinksReport is the stored report of the copy, or nil before it ran.
func LegacyLinksReport(ctx context.Context) (jsontext.Value, error) {
	setting, err := model.Find[models.Setting](ctx, models.SettingLegacyLinksReport)
	if db.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	return setting.Value.V, nil
}

type legacyPlan struct {
	report LegacyReport
	// customerOf is the customer each panel client's link should get, by the
	// client's record ID, for clients whose old rows named exactly one.
	customerOf map[int64]string
}

// applyLegacyCopy runs inside the caller's transaction, after the links were
// reconciled with clients, so every panel client has a link.
func applyLegacyCopy(ctx context.Context, clients []xui.ClientRecord) (LegacyReport, error) {
	plan, err := planLegacyCopy(ctx, clients)
	if err != nil {
		return LegacyReport{}, err
	}

	links, err := model.Query[models.ClientLink]().WhereIn("panel_client_id", slices.Collect(maps.Keys(plan.customerOf))).WhereNull("customer_id").Get(ctx)
	if err != nil {
		return LegacyReport{}, err
	}
	for _, link := range links {
		if err := model.Update(ctx, &link, db.Values{"customer_id": plan.customerOf[link.PanelClientID]}); err != nil {
			return LegacyReport{}, fmt.Errorf("give %s its customer: %w", link.PanelEmail, err)
		}
	}

	all, err := model.Query[models.ClientLink]().WhereNotNull("customer_id").OrderBy("panel_email").Get(ctx)
	if err != nil {
		return LegacyReport{}, err
	}
	for customerID, owned := range linksByCustomer(all) {
		unlinked := model.Query[models.Payment]().WhereEq("customer_id", customerID).WhereNull("client_link_id")
		if len(owned) > 1 {
			left, err := unlinked.Count(ctx)
			if err != nil {
				return LegacyReport{}, err
			}
			plan.report.PaymentsLeftOnCustomer += left

			continue
		}
		tied, err := unlinked.Update(ctx, db.Values{"client_link_id": owned[0].ID, "client_email": owned[0].PanelEmail})
		if err != nil {
			return LegacyReport{}, fmt.Errorf("tie the payments of customer %s to their client: %w", customerID, err)
		}
		plan.report.PaymentsLinked += int(tied)
	}

	plan.report.RanAt = date.Now(ctx).UTC()
	for key, value := range map[string]any{models.SettingLegacyLinksReport: plan.report, models.SettingLegacyLinksCopied: plan.report.RanAt} {
		if _, _, err := model.UpdateOrCreate[models.Setting](ctx, db.Values{"id": key}, db.Values{"value": db.NewJSON(value)}); err != nil {
			return LegacyReport{}, fmt.Errorf("record the legacy copy: %w", err)
		}
	}

	return plan.report, nil
}

// previewLegacyCopy works out the report of a copy from the links as they
// would be after a sync, without writing anything.
func previewLegacyCopy(ctx context.Context, clients []xui.ClientRecord) (LegacyReport, error) {
	plan, err := planLegacyCopy(ctx, clients)
	if err != nil {
		return LegacyReport{}, err
	}
	links, err := model.Query[models.ClientLink]().Get(ctx)
	if err != nil {
		return LegacyReport{}, err
	}

	current := map[int64]*string{}
	for _, link := range links {
		current[link.PanelClientID] = link.CustomerID
	}
	owners := map[string]int{}
	for _, client := range identified(clients) {
		customer := current[client.ID]
		if customer == nil {
			if planned, ok := plan.customerOf[client.ID]; ok {
				customer = &planned
			}
		}
		if customer != nil {
			owners[*customer]++
		}
	}

	for customerID, count := range owners {
		unlinked, err := model.Query[models.Payment]().WhereEq("customer_id", customerID).WhereNull("client_link_id").Count(ctx)
		if err != nil {
			return LegacyReport{}, err
		}
		if count > 1 {
			plan.report.PaymentsLeftOnCustomer += unlinked
		} else {
			plan.report.PaymentsLinked += unlinked
		}
	}
	plan.report.RanAt = date.Now(ctx).UTC()

	return plan.report, nil
}

// planLegacyCopy matches each panel client with the services rows that had a
// customer: by credential first, then, for clients no row has the credential
// of, by name among the rows no client claimed by credential.
func planLegacyCopy(ctx context.Context, clients []xui.ClientRecord) (legacyPlan, error) {
	plan := legacyPlan{customerOf: map[int64]string{}, report: LegacyReport{Conflicts: []LegacyConflict{}, MissingClients: []LegacyMissing{}}}
	rows, err := model.Query[models.Service]().With("customer").WhereNotNull("customer_id").OrderBy("xui_email").OrderBy("id").Get(ctx)
	if err != nil {
		return plan, err
	}

	panel := identified(clients)
	used := make([]bool, len(rows))
	byCredential := map[int64][]int{}
	for _, client := range panel {
		for i, row := range rows {
			if row.XuiID == client.Identity() {
				byCredential[client.ID] = append(byCredential[client.ID], i)
				used[i] = true
			}
		}
	}
	byName := map[int64][]int{}
	for _, client := range panel {
		if len(byCredential[client.ID]) > 0 {
			continue
		}
		for i, row := range rows {
			if !used[i] && row.XuiEmail == client.Email {
				byName[client.ID] = append(byName[client.ID], i)
			}
		}
	}
	for _, indexes := range byName {
		for _, i := range indexes {
			used[i] = true
		}
	}

	for _, client := range panel {
		matched, counter := byCredential[client.ID], &plan.report.MatchedByCredential
		if len(matched) == 0 {
			matched, counter = byName[client.ID], &plan.report.MatchedByName
		}
		customers := distinctCustomers(rows, matched)
		switch len(customers) {
		case 0:
		case 1:
			plan.customerOf[client.ID] = customers[0].ID
			*counter++
		default:
			plan.report.Conflicts = append(plan.report.Conflicts, LegacyConflict{Client: client.Email, Customers: customers})
		}
	}

	seen := map[[2]string]bool{}
	for i, row := range rows {
		key := [2]string{row.XuiEmail, *row.CustomerID}
		if used[i] || seen[key] {
			continue
		}
		seen[key] = true
		plan.report.MissingClients = append(plan.report.MissingClients, LegacyMissing{Client: row.XuiEmail, Customer: legacyCustomer(row)})
	}

	return plan, nil
}

func distinctCustomers(rows []models.Service, indexes []int) []LegacyCustomer {
	var customers []LegacyCustomer
	for _, i := range indexes {
		customer := legacyCustomer(rows[i])
		if !slices.ContainsFunc(customers, func(c LegacyCustomer) bool { return c.ID == customer.ID }) {
			customers = append(customers, customer)
		}
	}
	slices.SortFunc(customers, func(a, b LegacyCustomer) int { return cmp.Compare(a.ID, b.ID) })

	return customers
}

func legacyCustomer(row models.Service) LegacyCustomer {
	customer := LegacyCustomer{ID: *row.CustomerID}
	if row.Customer != nil {
		customer.Name = row.Customer.DisplayName()
	}

	return customer
}

func linksByCustomer(links []models.ClientLink) map[string][]models.ClientLink {
	owned := map[string][]models.ClientLink{}
	for _, link := range links {
		owned[*link.CustomerID] = append(owned[*link.CustomerID], link)
	}

	return owned
}
