package feature_test

import (
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"

	"app/models"
	"app/tests"
	"app/xui"
)

// legacyFixture is an install from before client links: services rows per
// (client, inbound) and payments that know only their customer.
type legacyFixture struct {
	byCredential, byName, conflictA, conflictB, gone, twoClients *models.Customer
	paymentCred, paymentName, paymentTwo                         *models.Payment
}

func seedLegacy(t *testing.T, client *laraveltest.Client, panel *tests.Panel) legacyFixture {
	t.Helper()
	f := legacyFixture{
		byCredential: create(t, client, &models.Customer{Name: ptr("Credential")}),
		byName:       create(t, client, &models.Customer{Name: ptr("Named")}),
		conflictA:    create(t, client, &models.Customer{Name: ptr("Conflict A")}),
		conflictB:    create(t, client, &models.Customer{Email: ptr("conflict-b@x.test")}),
		gone:         create(t, client, &models.Customer{Name: ptr("Gone")}),
		twoClients:   create(t, client, &models.Customer{Name: ptr("Two Clients")}),
	}

	panel.AddRecord(xui.ClientRecord{Email: "renamed-since", UUID: "u-cred", InboundIDs: []int64{1, 2}})
	panel.AddRecord(xui.ClientRecord{Email: "named", UUID: "u-rotated", InboundIDs: []int64{1}})
	panel.AddRecord(xui.ClientRecord{Email: "conflicted", UUID: "u-conflict", InboundIDs: []int64{1, 2}})
	panel.AddRecord(xui.ClientRecord{Email: "unlinked", UUID: "u-plain", InboundIDs: []int64{1}})
	panel.AddRecord(xui.ClientRecord{Email: "phone", UUID: "u-phone", InboundIDs: []int64{1}})
	panel.AddRecord(xui.ClientRecord{Email: "laptop", Password: "p-laptop", InboundIDs: []int64{2}})

	rows := []models.Service{
		{XuiID: "u-cred", XuiEmail: "old-name", InboundID: 1, CustomerID: &f.byCredential.ID},
		{XuiID: "u-cred", XuiEmail: "old-name", InboundID: 2, CustomerID: &f.byCredential.ID},
		{XuiID: "u-old", XuiEmail: "named", InboundID: 1, CustomerID: &f.byName.ID},
		{XuiID: "u-conflict", XuiEmail: "conflicted", InboundID: 1, CustomerID: &f.conflictA.ID},
		{XuiID: "u-conflict", XuiEmail: "conflicted", InboundID: 2, CustomerID: &f.conflictB.ID},
		{XuiID: "u-plain", XuiEmail: "unlinked", InboundID: 1},
		{XuiID: "u-gone", XuiEmail: "deleted-client", InboundID: 1, CustomerID: &f.gone.ID},
		{XuiID: "u-gone", XuiEmail: "deleted-client", InboundID: 2, CustomerID: &f.gone.ID},
		{XuiID: "u-phone", XuiEmail: "phone", InboundID: 1, CustomerID: &f.twoClients.ID},
		{XuiID: "p-laptop", XuiEmail: "laptop", InboundID: 2, CustomerID: &f.twoClients.ID},
	}
	for i := range rows {
		create(t, client, &rows[i])
	}

	f.paymentCred = create(t, client, &models.Payment{CustomerID: &f.byCredential.ID, InboundID: 1, AmountPaid: 1000})
	create(t, client, &models.Payment{CustomerID: &f.byCredential.ID, InboundID: 1, AmountPaid: 1100})
	f.paymentName = create(t, client, &models.Payment{CustomerID: &f.byName.ID, InboundID: 1, AmountPaid: 900})
	f.paymentTwo = create(t, client, &models.Payment{CustomerID: &f.twoClients.ID, InboundID: 1, AmountPaid: 700})

	return f
}

func TestTheFirstSyncCopiesTheOldServicesLinks(t *testing.T) {
	client, panel := signedIn(t)
	f := seedLegacy(t, client, panel)

	client.PostJSON("/api/admin/client/sync", nil).AssertOK().AssertJSONPath("obj.created", 6)

	client.AssertDatabaseCount("client_links", 6).
		AssertDatabaseHas("client_links", db.Values{"panel_email": "renamed-since", "panel_client_id": panel.Find("renamed-since").ID, "customer_id": f.byCredential.ID}).
		AssertDatabaseHas("client_links", db.Values{"panel_email": "named", "customer_id": f.byName.ID}).
		AssertDatabaseHas("client_links", db.Values{"panel_email": "conflicted", "customer_id": nil}).
		AssertDatabaseHas("client_links", db.Values{"panel_email": "unlinked", "customer_id": nil}).
		AssertDatabaseHas("client_links", db.Values{"panel_email": "phone", "customer_id": f.twoClients.ID}).
		AssertDatabaseHas("client_links", db.Values{"panel_email": "laptop", "customer_id": f.twoClients.ID})

	credLink := linkOf(t, client, panel.Find("renamed-since").ID)
	client.AssertDatabaseHas("payments", db.Values{"id": f.paymentCred.ID, "client_link_id": credLink.ID, "client_email": "renamed-since"}).
		AssertDatabaseHas("payments", db.Values{"id": f.paymentName.ID, "client_email": "named"}).
		AssertDatabaseHas("payments", db.Values{"id": f.paymentTwo.ID, "client_link_id": nil, "client_email": nil}).
		AssertDatabaseCount("services", 10)

	client.GetJSON("/api/admin/client-links/report").AssertOK().
		AssertJSONPath("obj.matchedByCredential", 3).
		AssertJSONPath("obj.matchedByName", 1).
		AssertJSONPath("obj.conflicts.0.client", "conflicted").
		AssertJSONCount("obj.conflicts.0.customers", 2).
		AssertJSONCount("obj.missingClients", 1).
		AssertJSONPath("obj.missingClients.0.client", "deleted-client").
		AssertJSONPath("obj.missingClients.0.customer.id", f.gone.ID).
		AssertJSONPath("obj.missingClients.0.customer.name", "Gone").
		AssertJSONPath("obj.paymentsLinked", 3).
		AssertJSONPath("obj.paymentsLeftOnCustomer", 1)
}

func TestTheLegacyCopyRunsOnlyOnce(t *testing.T) {
	client, panel := signedIn(t)
	seedLegacy(t, client, panel)
	client.PostJSON("/api/admin/client/sync", nil).AssertOK()

	late := create(t, client, &models.Customer{Name: ptr("Late")})
	panel.AddRecord(xui.ClientRecord{Email: "late", UUID: "u-late", InboundIDs: []int64{1}})
	create(t, client, &models.Service{XuiID: "u-late", XuiEmail: "late", InboundID: 1, CustomerID: &late.ID})

	client.PostJSON("/api/admin/client/sync", nil).AssertOK().AssertJSONPath("obj.created", 1)

	client.AssertDatabaseHas("client_links", db.Values{"panel_email": "late", "customer_id": nil})
}

func TestTheLegacyCopyReportIsNullBeforeItRuns(t *testing.T) {
	client, _ := signedIn(t)

	client.GetJSON("/api/admin/client-links/report").AssertOK().AssertJSONPath("obj", nil)
}

func TestADryRunOfTheLegacyCopyWritesNothing(t *testing.T) {
	client, panel := signedIn(t)
	f := seedLegacy(t, client, panel)

	client.Command("links:copy --dry-run").AssertSuccessful().
		AssertOutputContains("Dry run: nothing was written.").
		AssertOutputContains("Panel clients matched by credential: 3").
		AssertOutputContains("Panel clients matched by name: 1").
		AssertOutputContains("Conflict A (" + f.conflictA.ID + ")").
		AssertOutputContains("deleted-client: Gone").
		AssertOutputContains("Payments tied to their customer's only client: 3").
		AssertOutputContains("Payments left on customers with several clients: 1")

	client.AssertDatabaseCount("client_links", 0).
		AssertDatabaseMissing("settings", db.Values{"id": models.SettingLegacyLinksCopied}).
		AssertDatabaseMissing("settings", db.Values{"id": models.SettingLegacyLinksReport}).
		AssertDatabaseHas("payments", db.Values{"client_link_id": nil})
}

func TestTheLegacyCopyCommandRefusesASecondRunWithoutForce(t *testing.T) {
	client, panel := signedIn(t)
	f := seedLegacy(t, client, panel)

	client.Command("links:copy").AssertSuccessful().AssertOutputContains("Panel clients matched by credential: 3")
	client.AssertDatabaseHas("client_links", db.Values{"panel_email": "named", "customer_id": f.byName.ID})

	client.Command("links:copy").AssertFailed().AssertErrorOutputContains("already copied")

	if _, err := db.Table("services").WhereEq("xui_email", "conflicted").WhereEq("customer_id", f.conflictB.ID).Delete(client.Context()); err != nil {
		t.Fatal(err)
	}
	client.Command("links:copy --force").AssertSuccessful()

	client.AssertDatabaseHas("client_links", db.Values{"panel_email": "conflicted", "customer_id": f.conflictA.ID}).
		AssertDatabaseHas("client_links", db.Values{"panel_email": "named", "customer_id": f.byName.ID})
}
