package feature_test

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"math/rand/v2"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/webtest"

	"app/actions"
	"app/models"
	"app/tests"
)

func TestTheSeededGuidesArePublished(t *testing.T) {
	client := tests.New(t)

	client.GetJSON("/api/guides").AssertOK().
		AssertJSONCount("obj.devices", 5).
		AssertJSONPath("obj.devices.0.slug", "windows").
		AssertJSONPath("obj.devices.0.apps.0.slug", "netmod-client").
		AssertJSONPath("obj.devices.0.apps.0.recommended", true).
		AssertJSONPath("obj.devices.0.apps.0.downloads.0.label", "Download from SourceForge").
		AssertJSONPath("obj.devices.0.apps.0.installSteps.0.command", nil).
		AssertJSONCount("obj.problems", 3)
}

func TestThePublicGuidesHideDraftsAndFollowTheOrder(t *testing.T) {
	client, _ := signedIn(t)
	withoutGuides(t, client)
	android := addDevice(t, client, "android", true)
	draft := addDevice(t, client, "blackberry", false)
	ios := addDevice(t, client, "ios", true)
	first := addApp(t, client, android, "v2rayng", true)
	addApp(t, client, android, "half-done", false)
	last := addApp(t, client, android, "netmod", true)

	client.PutJSON("/api/admin/guides/order", map[string]any{"devices": []string{ios, draft, android}}).AssertOK().
		AssertJSONPath("obj.devices.1.id", draft)
	client.PutJSON("/api/admin/guides/order", map[string]any{"deviceId": android, "apps": []string{last, addApp(t, client, android, "later", false), first}}).
		AssertUnprocessable().
		AssertInvalid("apps")

	client.GetJSON("/api/guides").AssertOK().
		AssertJSONCount("obj.devices", 2).
		AssertJSONPath("obj.devices.0.slug", "ios").
		AssertJSONPath("obj.devices.0.apps", []any{}).
		AssertJSONPath("obj.devices.1.slug", "android").
		AssertJSONCount("obj.devices.1.apps", 2).
		AssertJSONPath("obj.devices.1.apps.0.id", first).
		AssertJSONPath("obj.devices.1.apps.1.id", last)

	client.GetJSON("/api/admin/guides").AssertOK().
		AssertJSONCount("obj.devices", 3).
		AssertJSONCount("obj.devices.2.apps", 4)
}

func TestReorderingNeedsEveryIDOnce(t *testing.T) {
	client, _ := signedIn(t)
	withoutGuides(t, client)
	android := addDevice(t, client, "android", true)
	ios := addDevice(t, client, "ios", true)
	app := addApp(t, client, android, "v2rayng", true)
	other := addApp(t, client, android, "netmod", true)

	client.PutJSON("/api/admin/guides/order", map[string]any{"devices": []string{ios}}).AssertUnprocessable().AssertInvalid("devices")
	client.PutJSON("/api/admin/guides/order", map[string]any{"devices": []string{ios, ios}}).AssertUnprocessable().AssertInvalid("devices")
	client.PutJSON("/api/admin/guides/order", map[string]any{}).AssertUnprocessable().AssertInvalid("devices")
	client.PutJSON("/api/admin/guides/order", map[string]any{"deviceId": "nope", "apps": []string{app}}).AssertNotFound()

	client.PutJSON("/api/admin/guides/order", map[string]any{"deviceId": android, "apps": []string{other, app}}).AssertOK().
		AssertJSONPath("obj.devices.0.apps.0.id", other).
		AssertJSONPath("obj.devices.0.apps.0.position", 0).
		AssertJSONPath("obj.devices.0.apps.1.position", 1)
}

func TestTheGuidesAnswerNotModifiedWhileUnchanged(t *testing.T) {
	client := tests.New(t)

	res := client.GetJSON("/api/guides").AssertOK().
		AssertHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=600").
		AssertHeaderPresent("ETag")
	etag := res.Header.Get("ETag")

	client.WithHeader("If-None-Match", etag).GetJSON("/api/guides").AssertNotModified()
	client.WithHeader("If-None-Match", `"stale"`).GetJSON("/api/guides").AssertOK()
}

func TestAdminChangesReachThePublicGuidesAtOnce(t *testing.T) {
	client, _ := signedIn(t)
	windows := deviceID(t, client, "windows")

	before := client.GetJSON("/api/guides").AssertOK().AssertJSONPath("obj.devices.0.name", "Windows").Header.Get("ETag")

	client.PutJSON("/api/admin/guides/devices/"+windows, map[string]any{"name": "Windows PCs"}).AssertOK().
		AssertJSONPath("obj.name", "Windows PCs").
		AssertJSONPath("obj.short", "Windows 10 and 11").
		AssertJSONCount("obj.apps", 3)

	res := client.WithHeader("If-None-Match", before).GetJSON("/api/guides").AssertOK().AssertJSONPath("obj.devices.0.name", "Windows PCs")
	if res.Header.Get("ETag") == before {
		t.Error("the ETag should change with the guides")
	}

	client.PutJSON("/api/admin/guides/devices/"+windows, map[string]any{"published": false}).AssertOK()
	client.GetJSON("/api/guides").AssertOK().AssertJSONCount("obj.devices", 4)
}

func TestGuideSlugsAreCheckedAndUniquePerDevice(t *testing.T) {
	client, _ := signedIn(t)
	windows := deviceID(t, client, "windows")
	macos := deviceID(t, client, "macos")

	client.PostJSON("/api/admin/guides/devices", map[string]any{"slug": "Chrome OS", "name": "Chromebook"}).
		AssertUnprocessable().AssertInvalid("slug")
	client.PostJSON("/api/admin/guides/devices", map[string]any{"slug": "windows", "name": "Windows again"}).
		AssertUnprocessable().AssertInvalidMessage("slug", "Another device already uses this slug.")
	client.PostJSON("/api/admin/guides/devices", map[string]any{"slug": "chromeos", "name": "Chromebook", "short": ""}).AssertOK().
		AssertJSONPath("obj.short", "").
		AssertJSONPath("obj.position", 5).
		AssertJSONPath("obj.apps", []any{})

	app := appBody(windows, "v2rayn")
	client.PostJSON("/api/admin/guides/apps", app).
		AssertUnprocessable().AssertInvalidMessage("slug", "Another app on this device already uses this slug.")
	client.PostJSON("/api/admin/guides/apps", appBody(windows, "-v2ray")).AssertUnprocessable().AssertInvalid("slug")
	client.PostJSON("/api/admin/guides/apps", appBody("missing", "hiddify")).AssertUnprocessable().AssertInvalid("deviceId")

	app["slug"] = "hiddify"
	app["logo"] = "javascript:alert(1)"
	app["installSteps"] = []any{map[string]any{"title": "Get it", "body": "Download it.", "image": "//evil.test/x.png"}}
	client.PostJSON("/api/admin/guides/apps", app).AssertUnprocessable().AssertInvalid("logo", "installSteps.0.image")

	app["logo"] = "/api/guides/images/abc.png"
	app["installSteps"] = []any{map[string]any{"title": "Get it", "body": "Download it.", "image": "https://hiddify.test/1.png", "command": ""}}
	created := client.PostJSON("/api/admin/guides/apps", app).AssertOK().
		AssertJSONPath("obj.deviceId", windows).
		AssertJSONPath("obj.position", 3).
		AssertJSONPath("obj.installSteps.0.command", nil).
		AssertJSONPath("obj.connectSteps", []any{}).
		JSON[struct {
		Obj models.GuideApp `json:"obj"`
	}]().Obj

	app["deviceId"] = macos
	app["name"] = "Hiddify for Mac"
	client.PutJSON("/api/admin/guides/apps/"+created.ID, app).AssertOK().
		AssertJSONPath("obj.deviceId", macos).
		AssertJSONPath("obj.position", 2)
	client.PutJSON("/api/admin/guides/apps/"+created.ID, app).AssertOK().AssertJSONPath("obj.position", 2)
	client.PutJSON("/api/admin/guides/apps/missing", app).AssertNotFound()
}

func TestOnlyOneAppIsRecommendedPerDevice(t *testing.T) {
	client, _ := signedIn(t)
	android := deviceID(t, client, "android")

	app := appBody(android, "hiddify")
	app["recommended"] = true
	client.PostJSON("/api/admin/guides/apps", app).AssertOK().AssertJSONPath("obj.recommended", true)

	client.AssertDatabaseHas("guide_apps", db.Values{"slug": "v2rayng", "recommended": false}).
		AssertDatabaseHas("guide_apps", db.Values{"slug": "hiddify", "recommended": true}).
		AssertDatabaseHas("guide_apps", db.Values{"slug": "v2box", "recommended": true})
}

func TestTheSharedProblemsCanBeReplaced(t *testing.T) {
	client, _ := signedIn(t)
	client.GetJSON("/api/guides").AssertOK()

	client.PutJSON("/api/admin/guides/problems", map[string]any{"problems": []any{map[string]any{"problem": "Slow"}}}).
		AssertUnprocessable().AssertInvalid("problems.0.solution")
	client.PutJSON("/api/admin/guides/problems", map[string]any{"problems": []any{
		map[string]any{"problem": "Slow", "solution": "Pick another server."},
	}}).AssertOK().AssertJSONPath("obj.0.problem", "Slow")

	client.GetJSON("/api/guides").AssertOK().
		AssertJSONCount("obj.problems", 1).
		AssertJSONPath("obj.problems.0.solution", "Pick another server.")

	client.PutJSON("/api/admin/guides/problems", map[string]any{"problems": []any{}}).AssertOK().AssertJSONPath("obj", []any{})
}

func TestGuideImagesAreCheckedStoredOnceAndServed(t *testing.T) {
	client, _ := signedIn(t)

	picture := webtest.FakeImage("file", "shot.png", 40, 30)
	url := client.Upload("/api/admin/guides/images", nil, picture).AssertOK().
		AssertJSONPathWhere("obj.url", func(url string) bool { return len(url) == len("/api/guides/images/")+64+len(".png") }).
		JSON[struct {
		Obj struct {
			URL string `json:"url"`
		} `json:"obj"`
	}]().Obj.URL
	client.Upload("/api/admin/guides/images", nil, picture).AssertOK().AssertJSONPath("obj.url", url)
	client.AssertDatabaseCount("guide_images", 1)

	served := client.Get(url).AssertOK().
		AssertHeader("Content-Type", "image/png").
		AssertHeader("Cache-Control", "public, max-age=31536000, immutable").
		AssertHeader("X-Content-Type-Options", "nosniff")
	if !bytes.Equal([]byte(served.Body), picture.Content) {
		t.Error("the image should be served back as uploaded")
	}
	client.Get("/api/guides/images/0000.png").AssertNotFound()

	svg := webtest.File{Field: "file", Name: "logo.png", Content: []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)}
	client.Upload("/api/admin/guides/images", nil, svg).AssertUnprocessable().AssertInvalid("file")
	client.Upload("/api/admin/guides/images", nil, webtest.File{Field: "file", Name: "a.png", Content: []byte("just text")}).
		AssertUnprocessable().AssertInvalid("file")
	client.Upload("/api/admin/guides/images", nil, webtest.File{Field: "file", Name: "big.png", Content: noisyPNG(t, 1000, 800)}).
		AssertUnprocessable().AssertInvalidMessage("file", "at most 2 MB")
	client.Upload("/api/admin/guides/images", nil).AssertUnprocessable().AssertInvalid("file")
}

func TestDeletingADeviceDeletesItsApps(t *testing.T) {
	client, _ := signedIn(t)
	windows := deviceID(t, client, "windows")

	client.DeleteJSON("/api/admin/guides/devices/" + windows).AssertOK()

	client.AssertDatabaseMissing("guide_devices", db.Values{"id": windows}).
		AssertDatabaseMissing("guide_apps", db.Values{"device_id": windows})
	client.GetJSON("/api/guides").AssertOK().AssertJSONCount("obj.devices", 4)
	client.DeleteJSON("/api/admin/guides/devices/" + windows).AssertNotFound()
}

func TestEditingGuidesNeedsSignIn(t *testing.T) {
	client := tests.New(t)
	windows := deviceID(t, client, "windows")

	client.GetJSON("/api/admin/guides").AssertUnauthorized()
	client.PostJSON("/api/admin/guides/devices", map[string]any{"slug": "chromeos", "name": "Chromebook"}).AssertUnauthorized()
	client.PutJSON("/api/admin/guides/devices/"+windows, map[string]any{"name": "Hacked"}).AssertUnauthorized()
	client.PutJSON("/api/admin/guides/problems", map[string]any{"problems": []any{}}).AssertUnauthorized()
	client.Upload("/api/admin/guides/images", nil, webtest.FakeImage("file", "x.png", 4, 4)).AssertUnauthorized()

	client.AssertDatabaseHas("guide_devices", db.Values{"id": windows, "name": "Windows"})
}

// withoutGuides removes the guides the migration seeds, for tests that build
// their own.
func withoutGuides(t *testing.T, client *laraveltest.Client) {
	t.Helper()
	if _, err := db.Exec(client.Context(), "delete from guide_devices"); err != nil {
		t.Fatal(err)
	}
	if err := actions.SaveGuideProblems(client.Context(), nil); err != nil {
		t.Fatal(err)
	}
}

func deviceID(t *testing.T, client *laraveltest.Client, slug string) string {
	t.Helper()
	id, err := db.Table("guide_devices").WhereEq("slug", slug).Value[string](client.Context(), "id")
	if err != nil {
		t.Fatal(err)
	}

	return id
}

func addDevice(t *testing.T, client *laraveltest.Client, slug string, published bool) string {
	t.Helper()

	return client.PostJSON("/api/admin/guides/devices", map[string]any{"slug": slug, "name": slug, "published": published}).AssertOK().
		JSON[struct {
		Obj models.GuideDevice `json:"obj"`
	}]().Obj.ID
}

func addApp(t *testing.T, client *laraveltest.Client, device, slug string, published bool) string {
	t.Helper()
	app := appBody(device, slug)
	app["published"] = published

	return client.PostJSON("/api/admin/guides/apps", app).AssertOK().
		JSON[struct {
		Obj models.GuideApp `json:"obj"`
	}]().Obj.ID
}

func appBody(device, slug string) map[string]any {
	return map[string]any{
		"deviceId":  device,
		"slug":      slug,
		"name":      slug,
		"summary":   "A VPN app.",
		"published": true,
		"downloads": []any{map[string]any{"label": "Get it", "url": "https://example.test/app"}},
	}
}

// noisyPNG is a PNG of random pixels, which don't compress, so it is about
// width*height*4 bytes.
func noisyPNG(t *testing.T, width, height int) []byte {
	t.Helper()
	picture := image.NewNRGBA(image.Rect(0, 0, width, height))
	for x := range width {
		for y := range height {
			picture.Set(x, y, color.NRGBA{uint8(rand.N(256)), uint8(rand.N(256)), uint8(rand.N(256)), 255})
		}
	}

	var out bytes.Buffer
	if err := png.Encode(&out, picture); err != nil {
		t.Fatal(err)
	}

	return out.Bytes()
}
