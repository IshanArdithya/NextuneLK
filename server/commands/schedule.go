package commands

import (
	"context"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/date"

	"app/actions"
	"app/services"
)

// SyncTick keeps the client links in step with the panel while the server
// runs, skipping a round when the dashboard synced recently.
var SyncTick = laravel.Tick{
	Name:        "xui-sync",
	Every:       30 * time.Second,
	Jitter:      5 * time.Second,
	Immediately: true,
	When:        func(host laravel.Host) bool { return host.IsServer() },
	Run: func(ctx context.Context) error {
		svc, now := services.From(ctx), date.Now(ctx)
		if !svc.Panel.Configured() || !svc.Sync.Due(now) {
			return nil
		}
		// Mark the round up front so an unreachable panel is reported once
		// an interval rather than on every tick.
		svc.Sync.Ran(now)

		_, err := actions.SyncPanel(ctx)

		return err
	},
}
