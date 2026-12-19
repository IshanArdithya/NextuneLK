package migrations

import (
	"context"
	_ "embed"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"time"
	"uuid"

	"go.laravel.com/db"
	"go.laravel.com/schema"
)

// setupGuides is the guides the frontend used to hardcode, as they were when
// they moved into the database.
//
//go:embed setup_guides.json
var setupGuides []byte

func createGuideTables(ctx context.Context) error {
	tables := []struct {
		name   string
		define func(*schema.Blueprint)
	}{
		{"guide_devices", func(table *schema.Blueprint) {
			table.Text("id").Primary()
			table.Text("slug").Unique()
			table.Text("name")
			table.Text("short").Default("")
			table.Boolean("published").Default(false)
			table.Integer("position").Default(0)
			table.Timestamps()
		}},
		{"guide_apps", func(table *schema.Blueprint) {
			table.Text("id").Primary()
			table.Text("device_id")
			table.Text("slug")
			table.Text("name")
			table.Text("summary")
			table.Boolean("recommended").Default(false)
			table.Boolean("published").Default(false)
			table.Integer("position").Default(0)
			table.Text("logo").Nullable()
			table.Text("note").Nullable()
			table.JSONB("downloads").Default("[]")
			table.JSONB("install_steps").Default("[]")
			table.JSONB("connect_steps").Default("[]")
			table.JSONB("problems").Default("[]")
			table.Timestamps()

			table.Unique("device_id", "slug")
			table.Index("device_id", "position")
			table.Foreign("device_id").References("guide_devices", "id").CascadeOnDelete().CascadeOnUpdate()
		}},
		{"guide_images", func(table *schema.Blueprint) {
			table.Text("id").Primary()
			table.Text("content_type")
			table.BigInteger("size")
			table.Binary("data")
			table.Timestamps()
		}},
		{"settings", func(table *schema.Blueprint) {
			table.Text("id").Primary()
			table.JSONB("value")
			table.Timestamps()
		}},
	}

	for _, t := range tables {
		if err := schema.Create(ctx, t.name, t.define); err != nil {
			return fmt.Errorf("create %s: %w", t.name, err)
		}
	}

	return seedGuides(ctx)
}

type seededGuides struct {
	Devices []struct {
		Slug  string `json:"slug"`
		Name  string `json:"name"`
		Short string `json:"short"`
		Apps  []struct {
			Slug         string         `json:"slug"`
			Name         string         `json:"name"`
			Summary      string         `json:"summary"`
			Recommended  bool           `json:"recommended"`
			Logo         *string        `json:"logo"`
			Note         *string        `json:"note"`
			Downloads    jsontext.Value `json:"downloads"`
			InstallSteps jsontext.Value `json:"installSteps"`
			ConnectSteps jsontext.Value `json:"connectSteps"`
			Problems     jsontext.Value `json:"problems"`
		} `json:"apps"`
	} `json:"devices"`
	Problems jsontext.Value `json:"problems"`
}

// seedGuides inserts the embedded guides, all published, in the file's order.
// It writes rows directly rather than through the models, so later model
// changes can't break it...
func seedGuides(ctx context.Context) error {
	var guides seededGuides
	if err := json.Unmarshal(setupGuides, &guides); err != nil {
		return fmt.Errorf("read setup guides: %w", err)
	}
	now := time.Now().UTC()

	for i, device := range guides.Devices {
		deviceID := uuid.NewV7().String()
		err := db.Table("guide_devices").Insert(ctx, db.Values{
			"id": deviceID, "slug": device.Slug, "name": device.Name, "short": device.Short,
			"published": true, "position": i, "created_at": now, "updated_at": now,
		})
		if err != nil {
			return fmt.Errorf("seed device %s: %w", device.Slug, err)
		}

		for j, app := range device.Apps {
			err := db.Table("guide_apps").Insert(ctx, db.Values{
				"id": uuid.NewV7().String(), "device_id": deviceID, "slug": app.Slug, "name": app.Name,
				"summary": app.Summary, "recommended": app.Recommended, "published": true, "position": j,
				"logo": app.Logo, "note": app.Note,
				"downloads": db.NewJSON(app.Downloads), "install_steps": db.NewJSON(app.InstallSteps),
				"connect_steps": db.NewJSON(app.ConnectSteps), "problems": db.NewJSON(app.Problems),
				"created_at": now, "updated_at": now,
			})
			if err != nil {
				return fmt.Errorf("seed app %s/%s: %w", device.Slug, app.Slug, err)
			}
		}
	}

	return db.Table("settings").Insert(ctx, db.Values{
		"id": "guides.problems", "value": db.NewJSON(guides.Problems), "created_at": now, "updated_at": now,
	})
}
