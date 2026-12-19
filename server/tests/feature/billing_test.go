package feature_test

import (
	"testing"
	"time"

	"go.laravel.com/db"

	"app/models"
)

func TestCustomersWithoutAnEmailDontCollide(t *testing.T) {
	client, _ := signedIn(t)

	client.PostJSON("/api/admin/customers", map[string]any{"name": "Nimal", "email": ""}).AssertOK().AssertJSONPath("obj.email", nil)
	client.PostJSON("/api/admin/customers", map[string]any{"name": "Sunil", "email": ""}).AssertOK()
	client.PostJSON("/api/admin/customers", map[string]any{"name": "Kamal", "email": "K@x.test"}).AssertOK().AssertJSONPath("obj.email", "k@x.test")
	client.PostJSON("/api/admin/customers", map[string]any{"name": "Copy", "email": "k@x.test"}).AssertUnprocessable()
	client.PostJSON("/api/admin/customers", map[string]any{"email": ""}).AssertUnprocessable()

	client.GetJSON("/api/admin/customers?sortBy=name&limit=1000").AssertOK().
		AssertJSONPath("pagination.total", 3).
		AssertJSONPath("obj.0.name", "Kamal")
}

func TestEditingACustomerChangesOnlyWhatWasSent(t *testing.T) {
	client, _ := signedIn(t)
	customer := create(t, client, &models.Customer{Name: ptr("Kamal"), Email: ptr("k@x.test"), Notes: ptr("vip")})

	client.PutJSON("/api/admin/customers/"+customer.ID, map[string]any{"email": ""}).AssertOK()
	client.AssertDatabaseHas("customers", db.Values{"id": customer.ID, "name": "Kamal", "email": nil, "notes": "vip"})

	client.PutJSON("/api/admin/customers/"+customer.ID, map[string]any{"name": ""}).AssertUnprocessable()
}

func TestRemovingACustomerWithPaymentsArchivesThem(t *testing.T) {
	client, _ := signedIn(t)
	paying := create(t, client, &models.Customer{Name: ptr("Paying")})
	create(t, client, &models.Payment{CustomerID: &paying.ID, InboundID: 1, AmountPaid: 900, Status: models.PaymentUnpaid})
	createLink(t, client, 7, "p", &paying.ID)
	createLink(t, client, 8, "p2", &paying.ID)
	fresh := create(t, client, &models.Customer{Name: ptr("Fresh")})

	client.GetJSON("/api/admin/customers/"+paying.ID+"/deletion-stats").AssertOK().
		AssertJSONPath("obj.linkedClients", 2).
		AssertJSONPath("obj.unpaidPayments", 1).
		AssertJSONPath("obj.totalOwed", 900)

	client.DeleteJSON("/api/admin/customers/"+paying.ID).AssertOK().AssertJSONPath("obj.archived", true)
	client.DeleteJSON("/api/admin/customers/"+fresh.ID).AssertOK().AssertJSONPath("obj.archived", false)

	client.AssertDatabaseHas("customers", db.Values{"id": paying.ID, "status": "ARCHIVED"}).
		AssertDatabaseMissing("customers", db.Values{"id": fresh.ID}).
		AssertDatabaseHas("client_links", db.Values{"panel_client_id": 7, "customer_id": nil}).
		AssertDatabaseCount("client_links", 2)
}

func TestPaymentsCanBeRefundedAndFilteredByDate(t *testing.T) {
	client, _ := signedIn(t)
	customer := create(t, client, &models.Customer{Name: ptr("Kamal"), Email: ptr("kamal@x.test")})

	res := client.PostJSON("/api/admin/payments", map[string]any{"customerId": customer.ID, "inboundId": 1, "amountPaid": 1200, "status": "PAID"}).
		AssertOK().
		AssertJSONPath("obj.customerName", "Kamal")
	payment := res.JSON[struct {
		Obj models.Payment `json:"obj"`
	}]().Obj
	if payment.PaymentDate == nil {
		t.Fatal("a paid payment should get a payment date")
	}

	client.PutJSON("/api/admin/payments/"+payment.ID, map[string]any{"status": "REFUNDED"}).AssertOK()
	client.AssertDatabaseHas("payments", db.Values{"id": payment.ID, "status": "REFUNDED"})

	today := time.Now().UTC().Format(time.DateOnly)
	client.GetJSON("/api/admin/payments/all?startDate="+today+"&endDate="+today).AssertOK().AssertJSONPath("pagination.total", 1)
	client.GetJSON("/api/admin/payments/all?startDate=2001-01-01&endDate=2001-01-31").AssertOK().AssertJSONPath("pagination.total", 0)
	client.GetJSON("/api/admin/payments/all?email=KAMAL").AssertOK().AssertJSONPath("pagination.total", 1)
	client.GetJSON("/api/admin/payments/"+customer.ID).AssertOK().AssertJSONPath("obj.0.id", payment.ID)
}

func TestPresetsMayHaveUnlimitedQuota(t *testing.T) {
	client, _ := signedIn(t)

	res := client.PostJSON("/api/admin/presets", map[string]any{"name": "Unlimited", "quotaGB": 0, "days": 30, "amount": 3000}).
		AssertOK().
		AssertJSONPath("obj.currency", "LKR").
		AssertJSONPath("obj.isActive", true)
	preset := res.JSON[struct {
		Obj models.Preset `json:"obj"`
	}]().Obj

	client.PutJSON("/api/admin/presets/"+preset.ID, map[string]any{"isActive": false}).AssertOK()
	client.GetJSON("/api/admin/presets").AssertOK().AssertJSONCount("obj", 0)
	client.GetJSON("/api/admin/presets/all").AssertOK().AssertJSONCount("obj", 1)
	client.DeleteJSON("/api/admin/presets/" + preset.ID).AssertOK()
}

func TestCustomersListTheClientsTheyPayFor(t *testing.T) {
	client, _ := signedIn(t)
	customer := create(t, client, &models.Customer{Name: ptr("Kamal"), Email: ptr("kamal@x.test")})
	zeta := createLink(t, client, 12, "zeta", &customer.ID)
	alpha := createLink(t, client, 11, "alpha", &customer.ID)
	create(t, client, &models.Customer{Name: ptr("Nobody")})

	client.GetJSON("/api/admin/customers?sortBy=name").AssertOK().
		AssertJSONPath("obj.0.name", "Kamal").
		AssertJSONCount("obj.0.linkedClients", 2).
		AssertJSONPath("obj.0.linkedClients.0.id", alpha.ID).
		AssertJSONPath("obj.0.linkedClients.0.clientId", 11).
		AssertJSONPath("obj.0.linkedClients.0.email", "alpha").
		AssertJSONPath("obj.0.linkedClients.1.id", zeta.ID).
		AssertJSONCount("obj.1.linkedClients", 0)

	client.GetJSON("/api/admin/customers/"+customer.ID).AssertOK().
		AssertJSONPath("obj.name", "Kamal").
		AssertJSONPath("obj.linkedClients.0.email", "alpha").
		AssertJSONPath("obj.linkedClients.1.email", "zeta")

	client.GetJSON("/api/admin/client/check-email?email=KAMAL@x.test").AssertOK().
		AssertJSONPath("obj.exists", true).
		AssertJSONPath("obj.customer.linkedClients.0.clientId", 11).
		AssertJSONCount("obj.customer.linkedClients", 2)
}

func TestPaymentsCanBeTiedToAClientAndListedByIt(t *testing.T) {
	client, _ := signedIn(t)
	customer := create(t, client, &models.Customer{Name: ptr("Kamal")})
	other := create(t, client, &models.Customer{Name: ptr("Other")})
	link := createLink(t, client, 21, "kamal-phone", &customer.ID)
	createLink(t, client, 22, "other-phone", &other.ID)
	createLink(t, client, 23, "kamal-tablet", &customer.ID)

	client.PostJSON("/api/admin/payments", map[string]any{"customerId": customer.ID, "amountPaid": 1000, "clientEmail": "kamal-phone"}).AssertOK().
		AssertJSONPath("obj.clientLinkId", link.ID).
		AssertJSONPath("obj.clientEmail", "kamal-phone")
	client.PostJSON("/api/admin/payments", map[string]any{"customerId": customer.ID, "amountPaid": 500, "clientEmail": "other-phone"}).AssertOK().
		AssertJSONPath("obj.clientLinkId", nil).
		AssertJSONPath("obj.clientEmail", nil)
	client.PostJSON("/api/admin/payments", map[string]any{"customerId": customer.ID, "amountPaid": 200}).AssertOK()
	client.PostJSON("/api/admin/payments", map[string]any{"customerId": customer.ID, "amountPaid": 300, "clientEmail": "kamal-tablet"}).AssertOK()

	client.GetJSON("/api/admin/payments/"+customer.ID).AssertOK().AssertJSONCount("obj", 4)
	// The client's own payments and the customer's untied ones, never another client's.
	client.GetJSON("/api/admin/payments/"+customer.ID+"?client=kamal-phone").AssertOK().
		AssertJSONCount("obj", 3).
		AssertJSONMissing(map[string]any{"amountPaid": 300})
}
