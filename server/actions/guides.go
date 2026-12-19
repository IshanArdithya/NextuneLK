package actions

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"fmt"
	"io"
	"maps"
	"slices"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/models"
	"app/reply"
	"app/services"
)

// Guides is every setup guide: the devices with their apps, and the
// troubleshooting shown on all of them.
type Guides struct {
	Devices   []models.GuideDevice  `json:"devices"`
	Problems  []models.GuideProblem `json:"problems"`
	UpdatedAt time.Time             `json:"updatedAt"`
}

// imageTypes are the uploads the guides accept, with the extension each is
// served under. SVG is left out because it can carry scripts.
var imageTypes = map[string]string{
	"image/png":  "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
	"image/gif":  "gif",
}

// GuideImageTypes lists the content types an uploaded guide image may have.
func GuideImageTypes() []string {
	return slices.Sorted(maps.Keys(imageTypes))
}

// PublishedGuides is the public guides response, from memory when nothing
// changed since it was last built.
func PublishedGuides(ctx context.Context) (services.GuidePage, error) {
	return services.From(ctx).Guides.Remember(ctx, func(ctx context.Context) (services.GuidePage, error) {
		guides, err := LoadGuides(ctx, false)
		if err != nil {
			return services.GuidePage{}, err
		}

		body, err := json.Marshal(struct {
			Success bool   `json:"success"`
			Obj     Guides `json:"obj"`
		}{true, guides})
		if err != nil {
			return services.GuidePage{}, fmt.Errorf("encode guides: %w", err)
		}
		sum := sha256.Sum256(body)

		return services.GuidePage{Body: body, ETag: `"` + hex.EncodeToString(sum[:16]) + `"`}, nil
	})
}

// LoadGuides returns the guides in their order; drafts only when asked, for
// the admin's editor.
func LoadGuides(ctx context.Context, drafts bool) (Guides, error) {
	devices := model.Query[models.GuideDevice]()
	if !drafts {
		devices = devices.WhereEq("published", true)
	}
	list, err := devices.
		WithQuery("apps", func(q *model.Builder[models.GuideApp]) *model.Builder[models.GuideApp] {
			if !drafts {
				q = q.WhereEq("published", true)
			}
			return q.OrderBy("position").OrderBy("id")
		}).
		OrderBy("position").OrderBy("id").
		Get(ctx)
	if err != nil {
		return Guides{}, err
	}

	problems, problemsChanged, err := guideProblems(ctx)
	if err != nil {
		return Guides{}, err
	}

	guides := Guides{Devices: list, Problems: problems, UpdatedAt: problemsChanged}
	for i := range guides.Devices {
		device := &guides.Devices[i]
		if device.Apps == nil {
			device.Apps = []models.GuideApp{}
		}
		guides.UpdatedAt = later(guides.UpdatedAt, device.UpdatedAt)
		for _, app := range device.Apps {
			guides.UpdatedAt = later(guides.UpdatedAt, app.UpdatedAt)
		}
	}

	return guides, nil
}

func later(a, b time.Time) time.Time {
	if b.After(a) {
		return b
	}

	return a
}

func guideProblems(ctx context.Context) ([]models.GuideProblem, time.Time, error) {
	setting, err := model.Find[models.Setting](ctx, models.SettingGuideProblems)
	if db.IsNotFound(err) {
		return []models.GuideProblem{}, time.Time{}, nil
	}
	if err != nil {
		return nil, time.Time{}, err
	}

	problems := []models.GuideProblem{}
	if err := json.Unmarshal(setting.Value.V, &problems); err != nil {
		return nil, time.Time{}, fmt.Errorf("read the guides' shared problems: %w", err)
	}

	return problems, setting.UpdatedAt, nil
}

// SaveGuideProblems replaces the troubleshooting shown on every guide.
func SaveGuideProblems(ctx context.Context, problems []models.GuideProblem) error {
	if problems == nil {
		problems = []models.GuideProblem{}
	}
	_, _, err := model.UpdateOrCreate[models.Setting](ctx,
		db.Values{"id": models.SettingGuideProblems},
		db.Values{"value": db.NewJSON(problems)},
	)

	return err
}

// AddGuideDevice creates a device after the existing ones.
func AddGuideDevice(ctx context.Context, device *models.GuideDevice) error {
	position, err := model.Query[models.GuideDevice]().Max[*int64](ctx, "position")
	if err != nil {
		return err
	}
	device.Position = next(position)

	if err := model.Create(ctx, device); err != nil {
		return err
	}
	device.Apps = []models.GuideApp{}

	return nil
}

// LoadGuideApps fills in a device's apps, drafts included, in their order.
func LoadGuideApps(ctx context.Context, device *models.GuideDevice) error {
	apps, err := model.Query[models.GuideApp]().WhereEq("device_id", device.ID).OrderBy("position").OrderBy("id").Get(ctx)
	if err != nil {
		return err
	}
	device.Apps = apps

	return nil
}

// AddGuideApp creates an app after the others of its device.
func AddGuideApp(ctx context.Context, app *models.GuideApp) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		position, err := lastAppPosition(ctx, app.DeviceID)
		if err != nil {
			return err
		}
		app.Position = next(position)

		if err := model.Create(ctx, app); err != nil {
			return err
		}

		return keepOneRecommended(ctx, app)
	})
}

// SaveGuideApp writes an edited app. An app moved to another device goes to
// the end of that device's list.
func SaveGuideApp(ctx context.Context, app *models.GuideApp, previousDeviceID string) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		if app.DeviceID != previousDeviceID {
			position, err := lastAppPosition(ctx, app.DeviceID)
			if err != nil {
				return err
			}
			app.Position = next(position)
		}

		if err := model.Save(ctx, app); err != nil {
			return err
		}

		return keepOneRecommended(ctx, app)
	})
}

// RemoveGuideApp deletes an app and marks its device as changed, so the
// guides' updatedAt moves on.
func RemoveGuideApp(ctx context.Context, app *models.GuideApp) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		if err := model.Delete(ctx, app); err != nil {
			return err
		}

		_, err := model.Query[models.GuideDevice]().WhereEq("id", app.DeviceID).Update(ctx, db.Values{"updated_at": date.Now(ctx)})

		return err
	})
}

func lastAppPosition(ctx context.Context, deviceID string) (*int64, error) {
	return model.Query[models.GuideApp]().WhereEq("device_id", deviceID).Max[*int64](ctx, "position")
}

func next(last *int64) int64 {
	if last == nil {
		return 0
	}

	return *last + 1
}

// keepOneRecommended clears the recommendation from the other apps of the
// device when this one is recommended.
func keepOneRecommended(ctx context.Context, app *models.GuideApp) error {
	if !app.Recommended {
		return nil
	}

	_, err := model.Query[models.GuideApp]().
		WhereEq("device_id", app.DeviceID).
		WhereNe("id", app.ID).
		WhereEq("recommended", true).
		Update(ctx, db.Values{"recommended": false})

	return err
}

// ReorderGuideDevices puts the devices in the order of ids, which must name
// every device once.
func ReorderGuideDevices(ctx context.Context, ids []string) error {
	devices, err := model.Query[models.GuideDevice]().Get(ctx)
	if err != nil {
		return err
	}
	if !sameMembers(ids, devices, func(d models.GuideDevice) string { return d.ID }) {
		return reply.Invalid("devices", "Send every device exactly once, in the new order.")
	}

	return db.Transaction(ctx, func(ctx context.Context) error {
		for _, device := range devices {
			if err := model.Update(ctx, &device, db.Values{"position": slices.Index(ids, device.ID)}); err != nil {
				return err
			}
		}

		return nil
	})
}

// ReorderGuideApps puts a device's apps in the order of ids, which must name
// every app of the device once.
func ReorderGuideApps(ctx context.Context, device *models.GuideDevice, ids []string) error {
	apps, err := model.Query[models.GuideApp]().WhereEq("device_id", device.ID).Get(ctx)
	if err != nil {
		return err
	}
	if !sameMembers(ids, apps, func(a models.GuideApp) string { return a.ID }) {
		return reply.Invalid("apps", "Send every app of this device exactly once, in the new order.")
	}

	return db.Transaction(ctx, func(ctx context.Context) error {
		for _, app := range apps {
			if err := model.Update(ctx, &app, db.Values{"position": slices.Index(ids, app.ID)}); err != nil {
				return err
			}
		}

		return nil
	})
}

// sameMembers reports whether ids names each of the rows once.
func sameMembers[T any](ids []string, rows []T, id func(T) string) bool {
	if len(ids) != len(rows) {
		return false
	}
	existing := make([]string, 0, len(rows))
	for _, row := range rows {
		existing = append(existing, id(row))
	}
	sorted := slices.Sorted(slices.Values(ids))

	return slices.Equal(slices.Compact(sorted), slices.Sorted(slices.Values(existing)))
}

// StoreGuideImage keeps an uploaded image under the hash of its bytes and
// returns the URL it is served at. The same picture uploaded again gets the
// same URL.
func StoreGuideImage(ctx context.Context, upload *web.Upload) (string, error) {
	extension, ok := imageTypes[upload.ContentType()]
	if !ok {
		return "", reply.Invalid("file", "Upload a PNG, JPEG, WebP or GIF image.")
	}

	file, err := upload.Open()
	if err != nil {
		return "", err
	}
	defer file.Close()
	data, err := io.ReadAll(file)
	if err != nil {
		return "", fmt.Errorf("read the uploaded image: %w", err)
	}

	sum := sha256.Sum256(data)
	name := hex.EncodeToString(sum[:]) + "." + extension
	_, _, err = model.FirstOrCreate[models.GuideImage](ctx,
		db.Values{"id": name},
		db.Values{"content_type": upload.ContentType(), "size": int64(len(data)), "data": data},
	)
	if err != nil {
		return "", err
	}

	return "/api/guides/images/" + name, nil
}
