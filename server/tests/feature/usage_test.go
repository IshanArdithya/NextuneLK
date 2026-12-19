package feature_test

import (
	"testing"

	"go.laravel.com/laraveltest"

	"app/tests"
	"app/xui"
)

func TestTheUsagePageShowsAClientsOwnUsageByName(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", SubID: "a1b2c3d4e5f60718", Enable: true, TotalGB: 10 * gb, ExpiryTime: -3 * 86_400_000, InboundIDs: []int64{1}})

	client.GetJSON("/api/external/getUsage/kamal").AssertOK().
		AssertJSONPath("success", true).
		AssertJSONPath("lookup", "name").
		AssertJSONPath("user.name", "kamal").
		AssertJSONPath("user.status", "Active").
		AssertJSONPath("user.quota.upload", "1.00").
		AssertJSONPath("user.quota.totalUsed", "4.00").
		AssertJSONPath("user.quota.total", "10.00").
		AssertJSONPath("user.expiry.pending_duration", "3 days").
		AssertJSONPath("serverStatus", "Online")
}

func TestTheUsagePageFindsAClientByItsPrivateLink(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", SubID: "a1b2c3d4e5f60718", Enable: true, TotalGB: 10 * gb, InboundIDs: []int64{1}})

	client.GetJSON("/api/external/getUsage/a1b2c3d4e5f60718").AssertOK().
		AssertJSONPath("lookup", "link").
		AssertJSONPath("user.name", "kamal").
		AssertJSONPath("user.quota.total", "10.00")
}

func TestUnknownUsageKeysAnswerTheSame404(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", SubID: "a1b2c3d4e5f60718", InboundIDs: []int64{1}})

	client.GetJSON("/api/external/getUsage/nobody").AssertNotFound().
		AssertJSONPath("success", false).
		AssertJSONPath("msg", "No account uses that email.")
	client.GetJSON("/api/external/getUsage/ffffffffffffffff").AssertNotFound().
		AssertJSONPath("msg", "No account uses that email.")
}

func TestTheUsagePageCanRefuseNameLookups(t *testing.T) {
	client := tests.New(t, laraveltest.Env(map[string]string{"USAGE_NAME_LOOKUP": "false"}))
	panel := tests.FakePanel(client)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", SubID: "a1b2c3d4e5f60718", Enable: true, InboundIDs: []int64{1}})

	client.GetJSON("/api/external/getUsage/kamal").AssertNotFound().
		AssertJSONPath("msg", "No account uses that email.")
	client.GetJSON("/api/external/getUsage/a1b2c3d4e5f60718").AssertOK().
		AssertJSONPath("lookup", "link")
}

func TestPingAnswersEmptyAndUncached(t *testing.T) {
	client, _ := signedIn(t)

	client.Get("/api/ping").AssertNoContent().AssertHeader("Cache-Control", "no-store")
}

func TestPingAllowsThreeTestsAMinute(t *testing.T) {
	client, _ := signedIn(t)

	for range 63 {
		client.Get("/api/ping").AssertNoContent()
	}
	client.Get("/api/ping").AssertTooManyRequests()
}

func TestWrongUsageLookupsAreLimitedPerAddress(t *testing.T) {
	client, panel := signedIn(t)
	panel.AddRecord(xui.ClientRecord{Email: "kamal", UUID: "u-1", SubID: "a1b2c3d4e5f60718", Enable: true, TotalGB: 10 * gb, InboundIDs: []int64{1}})

	for i := range 9 {
		client.GetJSON("/api/external/getUsage/guess-" + string(rune('a'+i))).AssertNotFound()
	}
	// a right answer neither counts nor is blocked yet
	client.GetJSON("/api/external/getUsage/kamal").AssertOK()

	client.GetJSON("/api/external/getUsage/guess-j").AssertNotFound()
	client.GetJSON("/api/external/getUsage/kamal").AssertTooManyRequests()
}
