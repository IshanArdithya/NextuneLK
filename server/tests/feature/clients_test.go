package feature_test

import (
	"maps"
	"slices"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/models"
	"app/xui"
)

const gb = int64(1 << 30)

func TestAddingAClientCreatesItOnThePanelAndRecordsTheLinkCustomerAndPayment(t *testing.T) {
	client, panel := signedIn(t)

	res := client.PostJSON("/api/admin/client/add", map[string]any{
		"email":                  "",
		"inboundIds":             []int{1, 2},
		"totalGB":                50,
		"startAfterFirstUseDays": 30,
		"flow":                   "xtls-rprx-vision",
		"customer":               map[string]any{"action": "create", "name": "Nimal", "email": "Nimal@Example.test"},
		"payment":                map[string]any{"amountPaid": 1500, "paid": true},
	}).AssertOK()

	if len(panel.Clients) != 1 {
		t.Fatalf("expected one client on the panel, got %d", len(panel.Clients))
	}
	created := panel.Clients[0]
	if created.Email == "" || created.TotalGB != 50*gb || created.ExpiryTime != -30*86_400_000 || !created.Enable || created.Flow != "xtls-rprx-vision" || created.SubID == "" {
		t.Fatalf("unexpected client on the panel: %+v", created)
	}
	if !slices.Equal(created.InboundIDs, []int64{1, 2}) {
		t.Fatalf("expected the client on inbounds 1 and 2, got %v", created.InboundIDs)
	}

	res.AssertJSONPath("obj.clientId", created.ID).AssertJSONPath("obj.xuiId", created.UUID)
	link := linkOf(t, client, created.ID)
	customer, err := model.Query[models.Customer]().WhereEq("email", "nimal@example.test").First(client.Context())
	if err != nil {
		t.Fatal(err)
	}
	res.AssertJSONPath("obj.linkId", link.ID)
	client.AssertDatabaseCount("client_links", 1).
		AssertDatabaseCount("services", 0).
		AssertDatabaseHas("client_links", db.Values{"panel_client_id": created.ID, "panel_email": created.Email, "customer_id": customer.ID}).
		AssertDatabaseHas("payments", db.Values{"customer_name": "Nimal", "amount_paid": 1500, "status": "PAID", "quota_gb": 50, "is_new_client": true, "client_link_id": link.ID, "client_email": created.Email})
}

func TestAddingAClientTakesOverALinkASyncMadeFirst(t *testing.T) {
	client, panel := signedIn(t)
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	panel.AddRecord(xui.ClientRecord{Email: "other", UUID: "u-9", InboundIDs: []int64{1}})
	client.PostJSON("/api/admin/client/sync", nil).AssertOK()

	client.PostJSON("/api/admin/client/add", map[string]any{
		"email":      "kamal",
		"inboundIds": []int{1},
		"customer":   map[string]any{"action": "link", "id": customer.ID},
	}).AssertOK()

	client.AssertDatabaseCount("client_links", 2).
		AssertDatabaseHas("client_links", db.Values{"panel_email": "kamal", "customer_id": customer.ID, "panel_client_id": panel.Find("kamal").ID})
}

func TestAClientIsNotCreatedWhenTheChosenCustomerIsGone(t *testing.T) {
	client, panel := signedIn(t)

	client.PostJSON("/api/admin/client/add", map[string]any{
		"email":      "ghost",
		"inboundIds": []int{1},
		"customer":   map[string]any{"action": "link", "id": "missing"},
	}).AssertUnprocessable().AssertJSONPath("errors.customerId.0", "That customer no longer exists.")

	if len(panel.Clients) != 0 {
		t.Fatal("no client should be created when the customer is invalid")
	}
}

func TestEditingAClientSendsOnlyTheChangedFields(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", Enable: false, Flow: "xtls-rprx-vision", Comment: "vip", LimitIP: 2, SubID: "sub1", InboundIDs: []int64{1}, ExpiryTime: -7 * 86_400_000})

	client.PutJSON("/api/admin/client/update", map[string]any{"email": "kamal", "totalGB": 10}).AssertOK()
	client.PutJSON("/api/admin/client/update", map[string]any{"email": "kamal", "enable": true}).AssertOK()

	updates := panel.Updates["kamal"]
	if len(updates) != 2 {
		t.Fatalf("expected two updates, got %v", updates)
	}
	if keys := slices.Sorted(maps.Keys(updates[0])); !slices.Equal(keys, []string{"totalGB"}) {
		t.Fatalf("the quota edit sent %v", updates[0])
	}
	if keys := slices.Sorted(maps.Keys(updates[1])); !slices.Equal(keys, []string{"enable"}) {
		t.Fatalf("the toggle sent %v", updates[1])
	}

	kept := panel.Find("kamal")
	if kept.Flow != "xtls-rprx-vision" || kept.Comment != "vip" || kept.LimitIP != 2 || kept.SubID != "sub1" || kept.ExpiryTime != -7*86_400_000 || !kept.Enable || kept.TotalGB != 10*gb {
		t.Fatalf("the edit changed settings it didn't send: %+v", kept)
	}
}

func TestRenamingAClientFollowsItsLink(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "old-name", UUID: "u-1", InboundIDs: []int64{1}})
	id := panel.Find("old-name").ID
	createLink(t, client, id, "old-name", nil)

	client.PutJSON("/api/admin/client/update", map[string]any{"email": "old-name", "newEmail": "new-name"}).AssertOK()

	client.AssertDatabaseHas("client_links", db.Values{"panel_client_id": id, "panel_email": "new-name"})
}

func TestResettingACycleNeedsALinkedCustomer(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1}})

	client.PostJSON("/api/admin/client/reset-cycle", map[string]any{"email": "kamal"}).AssertUnprocessable()

	if len(panel.Resets) != 0 {
		t.Fatal("traffic must not be reset when the cycle can't be billed")
	}
}

func TestResettingACycleKeepsTheClientsSettingsAndBillsTheCustomer(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", Flow: "xtls-rprx-vision", SubID: "sub1", LimitIP: 3, Comment: "vip", InboundIDs: []int64{1}, TotalGB: 100 * gb})
	customer := create(t, client, &models.Customer{Name: ptr("Kamal"), Email: ptr("kamal@example.test")})
	link := createLink(t, client, panel.Find("kamal").ID, "kamal", &customer.ID)

	client.PostJSON("/api/admin/client/reset-cycle", map[string]any{
		"email":                  "kamal",
		"startAfterFirstUseDays": 30,
		"payment":                map[string]any{"amountPaid": 2500, "paid": false},
	}).AssertOK().AssertJSONPath("obj.status", "UNPAID")

	if !slices.Equal(panel.Resets, []string{"kamal"}) {
		t.Fatalf("expected kamal's traffic to be reset, got %v", panel.Resets)
	}
	kept := panel.Find("kamal")
	if kept.Flow != "xtls-rprx-vision" || kept.SubID != "sub1" || kept.LimitIP != 3 || kept.Comment != "vip" || kept.TotalGB != 100*gb {
		t.Fatalf("the reset changed settings it shouldn't have: %+v", kept)
	}
	if kept.ExpiryTime != -30*86_400_000 || !kept.Enable {
		t.Fatalf("the reset didn't apply the new cycle: %+v", kept)
	}
	client.AssertDatabaseHas("payments", db.Values{"customer_id": customer.ID, "amount_paid": 2500, "status": "UNPAID", "is_new_client": false, "notes": "New cycle - traffic reset", "inbound_id": 1, "client_link_id": link.ID, "client_email": "kamal"})
}

func TestDeletingAClientForgetsItsLinkButKeepsTheCustomerAndPayments(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1, 2}})
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	link := createLink(t, client, panel.Find("kamal").ID, "kamal", &customer.ID)
	payment := create(t, client, &models.Payment{CustomerID: &customer.ID, InboundID: 1, AmountPaid: 900, ClientLinkID: &link.ID, ClientEmail: ptr("kamal")})

	client.PostJSON("/api/admin/client/delete", map[string]any{"email": "kamal"}).AssertOK()

	if panel.Find("kamal") != nil {
		t.Fatal("the client should be gone from the panel")
	}
	client.AssertDatabaseCount("client_links", 0).
		AssertDatabaseCount("customers", 1).
		AssertDatabaseHas("payments", db.Values{"id": payment.ID, "client_link_id": nil, "client_email": "kamal"})
}

func TestLinkingACustomerByTheClientsPanelID(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1, 2}})
	id := panel.Find("kamal").ID
	createLink(t, client, id, "kamal", nil)

	client.PostJSON("/api/admin/client/link", map[string]any{"clientId": id, "clientEmail": "kamal", "customer": "Kamal@Example.test"}).AssertOK()

	customer, err := model.Query[models.Customer]().WhereEq("email", "kamal@example.test").First(client.Context())
	if err != nil {
		t.Fatal(err)
	}
	client.AssertDatabaseHas("client_links", db.Values{"panel_client_id": id, "customer_id": customer.ID})

	client.PostJSON("/api/admin/client/unlink", map[string]any{"clientId": id, "clientEmail": "kamal"}).AssertOK()
	client.AssertDatabaseHas("client_links", db.Values{"panel_client_id": id, "customer_id": nil})

	client.PostJSON("/api/admin/client/link", map[string]any{"clientId": 999, "customer": "Kamal"}).AssertNotFound()
	client.PostJSON("/api/admin/client/unlink", map[string]any{"clientId": 999}).AssertNotFound()
	client.PostJSON("/api/admin/client/link", map[string]any{"xuiId": "u-1", "customer": "Kamal"}).AssertUnprocessable()
}

func TestLinkingAClientAddedOnThePanelSinceTheLastSyncSyncsFirst(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "fresh", UUID: "u-2", InboundIDs: []int64{1}})
	customer := create(t, client, &models.Customer{Name: ptr("Sunil")})

	client.PostJSON("/api/admin/client/link", map[string]any{"clientId": panel.Find("fresh").ID, "customerId": customer.ID}).AssertOK()

	client.AssertDatabaseHas("client_links", db.Values{"panel_email": "fresh", "customer_id": customer.ID})
}

func TestInboundsListTheirClientsWithTheirCustomers(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1}, TotalGB: 4 * gb, Enable: true})
	panel.Online = []string{"kamal"}
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	link := createLink(t, client, panel.Find("kamal").ID, "kamal", &customer.ID)

	client.GetJSON("/api/admin/inbounds").AssertOK().
		AssertJSONPath("obj.0.remark", "vless-main").
		AssertJSONPath("obj.0.clients.0.clientId", link.PanelClientID).
		AssertJSONPath("obj.0.clients.0.linkId", link.ID).
		AssertJSONPath("obj.0.clients.0.xuiId", "u-1").
		AssertJSONPath("obj.0.clientCount", 1).
		AssertJSONPath("obj.0.clients.0.email", "kamal").
		AssertJSONPath("obj.0.clients.0.customerName", "Kamal").
		AssertJSONPath("obj.0.clients.0.isOnline", true).
		AssertJSONPath("obj.0.clients.0.traffic.totalLimitFormatted", "4.00 GB").
		AssertJSONPath("obj.1.clientCount", 0)
}

func TestAClientsShareLinksComeFromThePanel(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", InboundIDs: []int64{1}})

	client.GetJSON("/api/admin/client/links?email=kamal").AssertOK().
		AssertJSONPath("obj.0", "vless://u-1@vpn.test:443?type=tcp&security=reality#kamal")
}
