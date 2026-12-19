package feature_test

import (
	"testing"

	"go.laravel.com/model"

	"app/accounts"
	"app/models"
	"app/tests"
)

// A better-auth hash of "s3cret&pass", as the old Node backend stored it.
const legacyHash = "364fc2c1a34acb9743e14cb4f9a8d3ce:4ceda41575f30bd837306c029e58c8b34a141c4f2563c071a2707e43ec088678d9d83f7dbcb00ba58421c14cc583fbf9af451c8c99e61b4f11cc973b54cbc68e"

func TestLegacyHashesVerify(t *testing.T) {
	if !accounts.VerifyLegacy(legacyHash, "s3cret&pass") {
		t.Fatal("the legacy hash should match its password")
	}
	if accounts.VerifyLegacy(legacyHash, "s3cret&pas") {
		t.Fatal("the legacy hash should not match another password")
	}
}

func TestALegacyAdminSignsInAndTheirHashIsUpgraded(t *testing.T) {
	client := tests.New(t)
	admin := create(t, client, &models.User{Name: "Old", Email: "old@nextune.test", Password: legacyHash})

	client.PostJSON("/api/auth/login", map[string]any{"email": "OLD@nextune.test", "password": "s3cret&pass"}).
		AssertOK().
		AssertJSONPath("obj.user.email", "old@nextune.test").
		AssertAuthenticated()

	upgraded, err := model.Find[models.User](client.Context(), admin.ID)
	if err != nil {
		t.Fatal(err)
	}
	if upgraded.Password[:4] != "$2y$" && upgraded.Password[:4] != "$2a$" {
		t.Fatalf("expected a bcrypt hash after sign-in, got %q", upgraded.Password[:10])
	}

	client.GetJSON("/api/auth/session").AssertOK().AssertJSONPath("obj.user.email", "old@nextune.test")
}

func TestAWrongPasswordIsRejected(t *testing.T) {
	client := tests.New(t)
	createAdmin(t, client, "admin@nextune.test", "correct horse 1", false)

	client.PostJSON("/api/auth/login", map[string]any{"email": "admin@nextune.test", "password": "nope"}).
		AssertUnauthorized().
		AssertJSONPath("success", false).
		AssertGuest()
}

func TestTheDashboardRequiresSignIn(t *testing.T) {
	client := tests.New(t)

	client.GetJSON("/api/admin/customers").AssertUnauthorized().AssertJSONPath("code", "UNAUTHENTICATED")
}

func TestAnAdminWithSeededCredentialsMustFinishSetupFirst(t *testing.T) {
	client := tests.New(t)
	tests.FakePanel(client)
	createAdmin(t, client, "admin@nextune.test", "correct-horse-42", true)
	as := client
	as.PostJSON("/api/auth/login", map[string]any{"email": "admin@nextune.test", "password": "correct-horse-42"}).
		AssertOK().
		AssertJSONPath("obj.user.needsPasswordChange", true)

	as.GetJSON("/api/admin/customers").AssertForbidden().AssertJSONPath("code", "SETUP_REQUIRED")

	as.PostJSON("/api/admin/auth/finalize-setup", map[string]any{"newEmail": "me@nextune.test", "newPassword": "short"}).
		AssertUnprocessable()

	as.PostJSON("/api/admin/auth/finalize-setup", map[string]any{"newEmail": "Me@Nextune.test", "newPassword": "a much better pass 9"}).
		AssertOK().
		AssertJSONPath("obj.user.email", "me@nextune.test").
		AssertJSONPath("obj.user.needsPasswordChange", false)

	as.GetJSON("/api/admin/customers").AssertOK()

	as.PostJSON("/api/admin/auth/finalize-setup", map[string]any{"newEmail": "me@nextune.test", "newPassword": "a much better pass 9"}).
		AssertForbidden()
}
