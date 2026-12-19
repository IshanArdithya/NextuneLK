package services

import (
	"context"
	"sync"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/config"

	"app/xui"
)

type Services struct {
	Panel  *xui.Client
	Sync   *SyncClock
	Guides *GuideCache
	// UsageNameLookup lets the public usage page find a client by its panel
	// email as well as by its subscription ID.
	UsageNameLookup bool
}

func New(env *config.Env, app *laravel.App) Services {
	return Services{
		Panel: xui.NewClient(
			env.String("XUI_WEB_URL", ""),
			env.String("XUI_API_TOKEN", ""),
			time.Duration(env.Int("XUI_TIMEOUT", 15))*time.Second,
		),
		Sync:            &SyncClock{Every: time.Duration(env.Int("SYNC_INTERVAL_SECONDS", 300)) * time.Second},
		Guides:          &GuideCache{},
		UsageNameLookup: env.Bool("USAGE_NAME_LOOKUP", true),
	}
}

func From(ctx context.Context) *Services {
	return laravel.ServicesOf[*Services](ctx)
}

// SyncClock spaces out background panel syncs; a sync the dashboard triggers
// also counts, so the next background run waits a full interval after it.
type SyncClock struct {
	Every time.Duration

	mu   sync.Mutex
	last time.Time
}

func (c *SyncClock) Due(now time.Time) bool {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.Every > 0 && now.Sub(c.last) >= c.Every
}

func (c *SyncClock) Ran(at time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.last = at
}
