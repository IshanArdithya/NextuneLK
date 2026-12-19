package actions

import (
	"context"

	"app/services"
)

// panelStatus says whether the VPN is up: "Online" while the panel's Xray
// core runs, "Offline" when it doesn't, "Unavailable" when the panel can't be
// reached.
func panelStatus(ctx context.Context) string {
	status, err := services.From(ctx).Panel.ServerStatus(ctx)
	switch {
	case err != nil || status == nil:
		return "Unavailable"
	case status.Xray.State == "running":
		return "Online"
	default:
		return "Offline"
	}
}
