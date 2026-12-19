package feature_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/models"
	"app/xui"
)

func TestSyncLinksEveryPanelClient(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1, 2}})
	panel.AddRecord(xui.ClientRecord{Email: "nimal", Password: "p-2", InboundIDs: []int64{2}})

	client.PostJSON("/api/admin/client/sync", nil).AssertOK().
		AssertJSONPath("obj.created", 2).
		AssertJSONPath("obj.rekeyed", 0).
		AssertJSONPath("obj.removalsHeld", 0)

	client.AssertDatabaseCount("client_links", 2).
		AssertDatabaseHas("client_links", db.Values{"panel_client_id": panel.Find("kamal").ID, "panel_email": "kamal", "customer_id": nil}).
		AssertDatabaseHas("client_links", db.Values{"panel_client_id": panel.Find("nimal").ID, "panel_email": "nimal"})
}

func TestSyncFollowsARenameAndACredentialChangeOnTheSameLink(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1}})
	id := panel.Find("kamal").ID
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	link := createLink(t, client, id, "kamal", &customer.ID)

	panel.Find("kamal").UUID = "u-rotated"
	client.PostJSON("/api/admin/client/sync", nil).AssertOK().AssertJSONPath("obj.updated", 0)
	panel.Find("kamal").Email = "kamal-phone"
	client.PostJSON("/api/admin/client/sync", nil).AssertOK().AssertJSONPath("obj.updated", 1)

	client.AssertDatabaseCount("client_links", 1).
		AssertDatabaseHas("client_links", db.Values{"id": link.ID, "panel_client_id": id, "panel_email": "kamal-phone", "customer_id": customer.ID})
}

// On SQLite the panel can give a new client the record ID of the client
// deleted just before it. That is a new client, not a rename.
func TestSyncTreatsAReusedRecordIDAsANewClient(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", SubID: "sub-kamal", InboundIDs: []int64{1}})
	id := panel.Find("kamal").ID
	client.PostJSON("/api/admin/client/sync", nil).AssertOK().AssertJSONPath("obj.created", 1)
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	link := linkOf(t, client, id)
	if err := model.Update(client.Context(), &link, db.Values{"customer_id": customer.ID}); err != nil {
		t.Fatal(err)
	}
	payment := create(t, client, &models.Payment{CustomerID: &customer.ID, AmountPaid: 100, ClientLinkID: &link.ID, ClientEmail: ptr("kamal")})

	panel.Remove("kamal")
	panel.AddRecord(xui.ClientRecord{ID: id, Email: "saman", UUID: "u-2", SubID: "sub-saman", InboundIDs: []int64{1}})
	client.PostJSON("/api/admin/client/sync", nil).AssertOK().
		AssertJSONPath("obj.removed", 1).
		AssertJSONPath("obj.created", 1).
		AssertJSONPath("obj.updated", 0)

	client.AssertDatabaseCount("client_links", 1).
		AssertDatabaseMissing("client_links", db.Values{"id": link.ID}).
		AssertDatabaseHas("client_links", db.Values{"panel_client_id": id, "panel_email": "saman", "customer_id": nil}).
		AssertDatabaseHas("payments", db.Values{"id": payment.ID, "client_link_id": nil, "client_email": "kamal", "customer_id": customer.ID})
}

func TestSyncFollowsARenameWithANewCredentialWhenTheSubscriptionStays(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", SubID: "sub-kamal", InboundIDs: []int64{1}})
	id := panel.Find("kamal").ID
	client.PostJSON("/api/admin/client/sync", nil).AssertOK()
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	link := linkOf(t, client, id)
	if err := model.Update(client.Context(), &link, db.Values{"customer_id": customer.ID}); err != nil {
		t.Fatal(err)
	}

	panel.Find("kamal").UUID = "u-rotated"
	panel.Find("kamal").Email = "kamal-phone"
	client.PostJSON("/api/admin/client/sync", nil).AssertOK().
		AssertJSONPath("obj.updated", 1).
		AssertJSONPath("obj.removed", 0)

	client.AssertDatabaseHas("client_links", db.Values{"id": link.ID, "panel_client_id": id, "panel_email": "kamal-phone", "customer_id": customer.ID})
}

func TestLinksNeverKeepTheCredentialItself(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-secret", SubID: "sub-kamal", InboundIDs: []int64{1}})
	client.PostJSON("/api/admin/client/sync", nil).AssertOK()

	link := linkOf(t, client, panel.Find("kamal").ID)
	if link.PanelSubID != "sub-kamal" || link.PanelCredential == "" || link.PanelCredential == "u-secret" {
		t.Fatalf("link fingerprint = %q / %q", link.PanelSubID, link.PanelCredential)
	}
}

func TestSyncRemovesTheLinkOfADeletedClientButPaymentsKeepItsName(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1}})
	panel.AddRecord(xui.ClientRecord{Email: "stays", UUID: "u-2", InboundIDs: []int64{1}})
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	link := createLink(t, client, panel.Find("kamal").ID, "kamal", &customer.ID)
	createLink(t, client, panel.Find("stays").ID, "stays", nil)
	payment := create(t, client, &models.Payment{CustomerID: &customer.ID, AmountPaid: 100, ClientLinkID: &link.ID, ClientEmail: ptr("kamal")})

	panel.Remove("kamal")
	client.PostJSON("/api/admin/client/sync", nil).AssertOK().AssertJSONPath("obj.removed", 1)

	client.AssertDatabaseMissing("client_links", db.Values{"id": link.ID}).
		AssertDatabaseHas("payments", db.Values{"id": payment.ID, "client_link_id": nil, "client_email": "kamal", "customer_id": customer.ID})
}

func TestSyncReKeysAClientDeletedAndAddedAgainUnderTheSameName(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1}})
	oldID := panel.Find("kamal").ID
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	link := createLink(t, client, oldID, "kamal", &customer.ID)

	panel.Remove("kamal")
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-new", InboundIDs: []int64{2}})
	newID := panel.Find("kamal").ID
	if newID == oldID {
		t.Fatal("the panel should give the re-added client a new ID")
	}

	client.PostJSON("/api/admin/client/sync", nil).AssertOK().
		AssertJSONPath("obj.rekeyed", 1).
		AssertJSONPath("obj.removed", 0).
		AssertJSONPath("obj.created", 0)

	client.AssertDatabaseCount("client_links", 1).
		AssertDatabaseHas("client_links", db.Values{"id": link.ID, "panel_client_id": newID, "customer_id": customer.ID})
}

func TestSyncKeepsEveryCustomerWhenThePanelIsRebuilt(t *testing.T) {
	client, panel := signedIn(t)
	customers := map[string]string{}
	for i := range 8 {
		email := fmt.Sprintf("client-%d", i)
		panel.AddRecord(xui.ClientRecord{Email: email, UUID: "u-" + email, InboundIDs: []int64{1}})
		customer := create(t, client, &models.Customer{Name: ptr("Customer " + email)})
		createLink(t, client, panel.Find(email).ID, email, &customer.ID)
		customers[email] = customer.ID
	}

	for i := range panel.Clients {
		panel.Clients[i].ID += 1000
		panel.Clients[i].UUID += "-rebuilt"
	}

	client.PostJSON("/api/admin/client/sync", nil).AssertOK().
		AssertJSONPath("obj.rekeyed", 8).
		AssertJSONPath("obj.removed", 0).
		AssertJSONPath("obj.removalsHeld", 0).
		AssertJSONPath("obj.created", 0)

	client.AssertDatabaseCount("client_links", 8)
	for email, customerID := range customers {
		client.AssertDatabaseHas("client_links", db.Values{"panel_email": email, "panel_client_id": panel.Find(email).ID, "customer_id": customerID})
	}
}

func TestSyncDoesNotDropLinksWhenThePanelListsNoClients(t *testing.T) {
	client, _ := signedIn(t)
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	createLink(t, client, 5, "kamal", &customer.ID)

	client.PostJSON("/api/admin/client/sync", nil).AssertOK().AssertJSONPath("obj.skipped", true)

	client.AssertDatabaseCount("client_links", 1)
}

func TestSyncHoldsAMassRemoval(t *testing.T) {
	client, panel := signedIn(t)
	for i := range 8 {
		email := fmt.Sprintf("client-%d", i)
		panel.AddRecord(xui.ClientRecord{Email: email, UUID: "u-" + email, InboundIDs: []int64{1}})
		createLink(t, client, panel.Find(email).ID, email, nil)
	}
	for i := range 6 {
		panel.Remove(fmt.Sprintf("client-%d", i))
	}
	panel.AddRecord(xui.ClientRecord{Email: "newcomer", UUID: "u-new", InboundIDs: []int64{1}})

	client.PostJSON("/api/admin/client/sync", nil).AssertOK().
		AssertJSONPath("obj.removalsHeld", 6).
		AssertJSONPath("obj.removed", 0).
		AssertJSONPath("obj.created", 1)

	client.AssertDatabaseCount("client_links", 9)
}

func TestReadingInboundsWithoutDriftWritesNothing(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1}})
	panel.AddRecord(xui.ClientRecord{Email: "nimal", UUID: "u-2", InboundIDs: []int64{2}})

	client.GetJSON("/api/admin/inbounds").AssertOK()
	before := allLinks(t, client)
	if len(before) != 2 {
		t.Fatalf("the first read should link both clients, got %d links", len(before))
	}

	client.Travel(time.Hour)
	client.GetJSON("/api/admin/inbounds").AssertOK().AssertJSONPath("obj.0.clients.0.linkId", before[panel.Find("kamal").ID].ID)

	after := allLinks(t, client)
	for id, link := range before {
		if !after[id].UpdatedAt.Equal(link.UpdatedAt) || after[id].ID != link.ID {
			t.Fatalf("a read without drift changed the link of client %d: %+v -> %+v", id, link, after[id])
		}
	}
	if len(after) != 2 {
		t.Fatalf("a read without drift changed the links: %d", len(after))
	}
}

func TestReadingInboundsSyncsWhenThePanelChanged(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1}})
	client.GetJSON("/api/admin/inbounds").AssertOK()

	panel.Find("kamal").Email = "kamal-renamed"
	panel.AddRecord(xui.ClientRecord{Email: "nimal", UUID: "u-2", InboundIDs: []int64{1}})

	client.GetJSON("/api/admin/inbounds").AssertOK().
		AssertJSONPath("obj.0.clients.0.email", "kamal-renamed").
		AssertJSONPath("obj.0.clients.1.linkId", linkOf(t, client, panel.Find("nimal").ID).ID)
	client.AssertDatabaseHas("client_links", db.Values{"panel_client_id": panel.Find("kamal-renamed").ID, "panel_email": "kamal-renamed"})
}

func allLinks(t *testing.T, client interface{ Context() context.Context }) map[int64]models.ClientLink {
	t.Helper()
	links, err := model.Query[models.ClientLink]().Get(client.Context())
	if err != nil {
		t.Fatal(err)
	}
	byID := map[int64]models.ClientLink{}
	for _, link := range links {
		byID[link.PanelClientID] = link
	}

	return byID
}
