package commands

import (
	"context"

	"go.laravel.com/console"

	"app/actions"
)

// SyncPanel brings the client links in step with the 3x-ui panel's clients.
type SyncPanel struct{}

func (*SyncPanel) Name() string        { return "xui:sync" }
func (*SyncPanel) Description() string { return "Sync the client links with the 3x-ui panel" }

func (*SyncPanel) Run(ctx context.Context, c *console.Console) error {
	result, err := actions.SyncPanel(ctx)
	if err != nil {
		return err
	}
	if result.Skipped {
		c.Error("The panel listed no clients, so nothing was removed.")

		return nil
	}

	c.Info(actions.DescribeSync(result))

	return nil
}
