package feature_test

import (
	"testing"

	"go.laravel.com/hash"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"app/models"
	"app/tests"
)

// signedIn returns a client acting as an admin who finished setup, and the
// fake panel the app talks to.
func signedIn(t *testing.T) (*laraveltest.Client, *tests.Panel) {
	t.Helper()
	client := tests.New(t)
	panel := tests.FakePanel(client)
	admin := createAdmin(t, client, "admin@nextune.test", "correct horse 1", false)

	return client.ActingAs(admin), panel
}

func createAdmin(t *testing.T, client *laraveltest.Client, email, password string, needsSetup bool) *models.User {
	t.Helper()
	ctx := client.Context()
	hashed, err := hash.Make(ctx, password)
	if err != nil {
		t.Fatal(err)
	}
	user := models.User{Name: "Admin", Email: email, Password: hashed, NeedsPasswordChange: needsSetup}
	if err := model.Create(ctx, &user); err != nil {
		t.Fatal(err)
	}

	return &user
}

func create[T any](t *testing.T, client *laraveltest.Client, m *T) *T {
	t.Helper()
	if err := model.Create(client.Context(), m); err != nil {
		t.Fatal(err)
	}

	return m
}

func ptr[T any](v T) *T { return &v }

func createLink(t *testing.T, client *laraveltest.Client, panelClientID int64, email string, customerID *string) *models.ClientLink {
	t.Helper()

	return create(t, client, &models.ClientLink{PanelClientID: panelClientID, PanelEmail: email, CustomerID: customerID})
}

func linkOf(t *testing.T, client *laraveltest.Client, panelClientID int64) models.ClientLink {
	t.Helper()
	link, err := model.Query[models.ClientLink]().WhereEq("panel_client_id", panelClientID).First(client.Context())
	if err != nil {
		t.Fatalf("no link for panel client %d: %v", panelClientID, err)
	}

	return link
}
