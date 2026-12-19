package actions

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/task"
	"go.laravel.com/web"

	"app/services"
	"app/xui"
)

// Usage is what the public usage page shows a client about their own account.
type Usage struct {
	Success bool `json:"success"`
	// Lookup says how the key was read: "link" for a client's subscription
	// ID, "name" for its panel email.
	Lookup       string    `json:"lookup"`
	User         UsageUser `json:"user"`
	ServerStatus string    `json:"serverStatus"`
}

type UsageUser struct {
	Name       string      `json:"name"`
	Status     string      `json:"status"`
	IsOnline   bool        `json:"isOnline"`
	LastOnline *int64      `json:"lastOnline"`
	Quota      UsageQuota  `json:"quota"`
	Expiry     UsageExpiry `json:"expiry"`
}

// UsageQuota holds gigabytes as fixed two-decimal text, as the page shows them.
type UsageQuota struct {
	Upload      string  `json:"upload"`
	Download    string  `json:"download"`
	TotalUsed   string  `json:"totalUsed"`
	Total       *string `json:"total"`
	PercentUsed float64 `json:"percentUsed"`
}

type UsageExpiry struct {
	// Date is the expiry in the server's time zone; Timestamp (unix ms) lets
	// the page show it in the visitor's own time zone instead.
	Date            *string `json:"date"`
	Timestamp       *int64  `json:"timestamp"`
	Remaining       string  `json:"remaining"`
	PendingDuration *string `json:"pending_duration"`
}

// ClientUsage looks a client up by its subscription ID (its private link),
// else, unless USAGE_NAME_LOOKUP is off, by its panel email. Unknown keys
// answer 404 with one message either way, so the page can't tell which kind
// of key exists.
func ClientUsage(ctx context.Context, key string) (Usage, error) {
	svc := services.From(ctx)
	panel := svc.Panel
	notFound := web.Errorf(http.StatusNotFound, "No account uses that email.")

	email, lookup := "", "link"
	record, err := panel.ClientBySubID(ctx, key)
	switch {
	case err == nil && record != nil && record.Email != "":
		email = record.Email
	case !svc.UsageNameLookup:
		if err != nil && !xui.IsRejected(err) {
			return Usage{}, err
		}

		return Usage{}, notFound
	default:
		if err != nil && !xui.IsRejected(err) {
			slog.WarnContext(ctx, "usage lookup by subscription ID failed, trying the name", "error", err)
		}
		email, lookup = key, "name"
	}

	traffic, err := panel.Traffic(ctx, email)
	if xui.IsRejected(err) || (err == nil && (traffic == nil || traffic.Email == "")) {
		return Usage{}, notFound
	}
	if err != nil {
		return Usage{}, err
	}

	var (
		serverStatus string
		online       bool
	)
	_ = task.Run(ctx,
		func(ctx context.Context) error {
			serverStatus = panelStatus(ctx)

			return nil
		},
		func(ctx context.Context) error {
			if onlines, err := panel.Onlines(ctx); err == nil {
				online = slices.Contains(onlines, email)
			}

			return nil
		},
	)

	return Usage{Success: true, Lookup: lookup, User: usageUser(*traffic, online, date.Now(ctx)), ServerStatus: serverStatus}, nil
}

func usageUser(t xui.Traffic, online bool, now time.Time) UsageUser {
	used := t.Up + t.Down
	user := UsageUser{
		Name:     t.Email,
		IsOnline: online,
		Quota: UsageQuota{
			Upload:    gigabytes(t.Up),
			Download:  gigabytes(t.Down),
			TotalUsed: gigabytes(used),
		},
		Expiry: UsageExpiry{Remaining: "N/A"},
	}
	if t.LastOnline > 0 {
		user.LastOnline = &t.LastOnline
	}
	if t.Total > 0 {
		total := gigabytes(t.Total)
		user.Quota.Total = &total
		user.Quota.PercentUsed = trafficView(t.Up, t.Down, t.Total).PercentUsed
	}

	expired := false
	switch {
	case t.ExpiryTime < 0:
		pending := humanDuration(time.Duration(-t.ExpiryTime) * time.Millisecond)
		user.Expiry.PendingDuration = &pending
	case t.ExpiryTime > 0:
		at := time.UnixMilli(t.ExpiryTime)
		formatted := at.In(time.Local).Format("Jan 2, 2006, 3:04 PM")
		user.Expiry.Date = &formatted
		user.Expiry.Timestamp = &t.ExpiryTime
		if at.Before(now) {
			expired = true
			user.Expiry.Remaining = "Expired"
		} else if left := at.Sub(now); left < time.Minute {
			user.Expiry.Remaining = "Less than a minute"
		} else {
			user.Expiry.Remaining = humanDuration(left)
		}
	}

	switch {
	case t.Enable:
		user.Status = "Active"
	case expired:
		user.Status = "Expired"
	case t.Total > 0 && used >= t.Total:
		user.Status = "Inactive - Quota Exceeded"
	default:
		user.Status = "Disabled"
	}

	return user
}

// humanDuration names a duration by its largest whole unit: "3 days", "1 hour".
func humanDuration(d time.Duration) string {
	unit, n := "minute", int64(d/time.Minute)
	if days := int64(d / (24 * time.Hour)); days >= 1 {
		unit, n = "day", days
	} else if hours := int64(d / time.Hour); hours >= 1 {
		unit, n = "hour", hours
	}
	if n != 1 {
		unit += "s"
	}

	return fmt.Sprintf("%d %s", n, unit)
}

func gigabytes(bytes int64) string {
	return strconv.FormatFloat(float64(bytes)/xui.BytesPerGB, 'f', 2, 64)
}
