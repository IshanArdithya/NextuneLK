package actions

import (
	"context"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"log/slog"
	"math"
	"slices"
	"strconv"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/model"
	"go.laravel.com/task"

	"app/models"
	"app/services"
	"app/xui"
)

type InboundView struct {
	ID             int64          `json:"id"`
	Remark         string         `json:"remark"`
	Protocol       string         `json:"protocol"`
	Port           int64          `json:"port"`
	Enable         bool           `json:"enable"`
	Up             int64          `json:"up"`
	Down           int64          `json:"down"`
	Total          int64          `json:"total"`
	UpFormatted    string         `json:"upFormatted"`
	DownFormatted  string         `json:"downFormatted"`
	TotalFormatted string         `json:"totalFormatted"`
	Clients        []ClientView   `json:"clients"`
	ClientCount    int            `json:"clientCount"`
	StreamSettings jsontext.Value `json:"streamSettings"`
}

type ClientView struct {
	// ID and XuiID are the client's credential; ClientID is the panel's
	// record ID, which links key on.
	ID            string      `json:"id"`
	XuiID         string      `json:"xuiId"`
	ClientID      int64       `json:"clientId"`
	LinkID        *string     `json:"linkId"`
	InboundID     int64       `json:"inboundId"`
	InboundIDs    []int64     `json:"inboundIds"`
	Email         string      `json:"email"`
	CustomerID    *string     `json:"customerId"`
	CustomerName  *string     `json:"customerName"`
	CustomerEmail *string     `json:"customerEmail"`
	Enable        bool        `json:"enable"`
	Flow          string      `json:"flow"`
	LimitIP       int64       `json:"limitIp"`
	LimitHwid     int64       `json:"limitHwid"`
	SubID         string      `json:"subId"`
	Comment       string      `json:"comment"`
	Group         string      `json:"group"`
	Reset         int64       `json:"reset"`
	TgID          int64       `json:"tgId"`
	TotalGB       int64       `json:"totalGB"`
	ExpiryTime    int64       `json:"expiryTime"`
	Expiry        Expiry      `json:"expiry"`
	Traffic       TrafficView `json:"traffic"`
	IsOnline      bool        `json:"isOnline"`
	LastOnline    int64       `json:"lastOnline"`
	StatsEnabled  bool        `json:"statsEnabled"`
}

type Expiry struct {
	Type          string     `json:"type"`
	Date          *time.Time `json:"date"`
	IsExpired     bool       `json:"isExpired"`
	RemainingDays int64      `json:"remainingDays"`
	DurationDays  int64      `json:"durationDays"`
	DurationMs    int64      `json:"durationMs"`
}

type TrafficView struct {
	Up                  int64   `json:"up"`
	Down                int64   `json:"down"`
	TotalUsed           int64   `json:"totalUsed"`
	UpFormatted         string  `json:"upFormatted"`
	DownFormatted       string  `json:"downFormatted"`
	TotalUsedFormatted  string  `json:"totalUsedFormatted"`
	TotalLimit          int64   `json:"totalLimit"`
	TotalLimitFormatted string  `json:"totalLimitFormatted"`
	PercentUsed         float64 `json:"percentUsed"`
}

// Inbounds loads the panel's inbounds and clients and joins each client to
// its link and customer. It syncs the links only when they no longer match
// the panel, so an ordinary read writes nothing.
func Inbounds(ctx context.Context) ([]InboundView, error) {
	panel := services.From(ctx).Panel

	var (
		inbounds   []xui.Inbound
		clients    []xui.ClientRecord
		onlines    []string
		lastOnline map[string]int64
	)
	err := task.Run(ctx,
		func(ctx context.Context) (err error) { inbounds, err = panel.Inbounds(ctx); return err },
		func(ctx context.Context) (err error) { clients, err = panel.Clients(ctx); return err },
		func(ctx context.Context) error {
			onlines, _ = panel.Onlines(ctx)
			lastOnline, _ = panel.LastOnline(ctx)

			return nil
		},
	)
	if err != nil {
		return nil, err
	}

	links, err := clientLinks(ctx)
	if err != nil {
		return nil, err
	}
	if hasLinkDrift(clients, links) {
		if _, err := SyncLinks(ctx, clients); err != nil {
			slog.ErrorContext(ctx, "panel sync failed while listing inbounds", "error", err)
		}
		if links, err = clientLinks(ctx); err != nil {
			return nil, err
		}
	}

	now := date.Now(ctx)
	views := make([]InboundView, 0, len(inbounds))
	for _, inbound := range inbounds {
		view := InboundView{
			ID:             inbound.ID,
			Remark:         inbound.Remark,
			Protocol:       inbound.Protocol,
			Port:           inbound.Port,
			Enable:         inbound.Enable,
			Up:             inbound.Up,
			Down:           inbound.Down,
			Total:          inbound.Total,
			UpFormatted:    FormatBytes(inbound.Up),
			DownFormatted:  FormatBytes(inbound.Down),
			TotalFormatted: formatLimit(inbound.Total),
			Clients:        []ClientView{},
			StreamSettings: decodedJSON(inbound.StreamSettings),
		}

		for _, client := range clients {
			if !slices.Contains(client.InboundIDs, inbound.ID) {
				continue
			}

			stats := client.Traffic
			if stats == nil {
				stats = statsFor(inbound.ClientStats, client.Email)
			}
			view.Clients = append(view.Clients, clientView(client, inbound.ID, stats, linkFor(links, client), slices.Contains(onlines, client.Email), lastOnline[client.Email], now))
		}
		view.ClientCount = len(view.Clients)
		views = append(views, view)
	}

	return views, nil
}

func clientView(client xui.ClientRecord, inboundID int64, stats *xui.Traffic, link *models.ClientLink, online bool, lastOnline int64, now time.Time) ClientView {
	view := ClientView{
		ID:           client.Identity(),
		XuiID:        client.Identity(),
		ClientID:     client.ID,
		InboundID:    inboundID,
		InboundIDs:   client.InboundIDs,
		Email:        client.Email,
		Enable:       client.Enable,
		Flow:         client.Flow,
		LimitIP:      client.LimitIP,
		LimitHwid:    client.LimitHwid,
		SubID:        client.SubID,
		Comment:      client.Comment,
		Group:        client.Group,
		Reset:        client.Reset,
		TgID:         client.TgID,
		TotalGB:      client.TotalGB,
		ExpiryTime:   client.ExpiryTime,
		Expiry:       ExpiryOf(client.ExpiryTime, now),
		IsOnline:     online,
		LastOnline:   lastOnline,
		StatsEnabled: true,
	}

	limit := client.TotalGB
	if stats != nil {
		view.StatsEnabled = stats.Enable
		if stats.Total > 0 {
			limit = stats.Total
		}
		if view.LastOnline == 0 {
			view.LastOnline = stats.LastOnline
		}
		view.Traffic = trafficView(stats.Up, stats.Down, limit)
	} else {
		view.Traffic = trafficView(0, 0, limit)
	}

	if link != nil {
		view.LinkID = &link.ID
		view.CustomerID = link.CustomerID
		if link.Customer != nil {
			view.CustomerName = link.Customer.Name
			view.CustomerEmail = link.Customer.Email
		}
	}

	return view
}

// clientLinks loads every link with its customer, by panel record ID.
func clientLinks(ctx context.Context) (map[int64]*models.ClientLink, error) {
	links, err := model.Query[models.ClientLink]().With("customer").Get(ctx)
	if err != nil {
		return nil, err
	}

	byID := make(map[int64]*models.ClientLink, len(links))
	for i := range links {
		byID[links[i].PanelClientID] = &links[i]
	}

	return byID, nil
}

func linkFor(links map[int64]*models.ClientLink, client xui.ClientRecord) *models.ClientLink {
	if client.ID <= 0 {
		return nil
	}

	return links[client.ID]
}

func statsFor(stats []xui.Traffic, email string) *xui.Traffic {
	for i, s := range stats {
		if s.Email == email {
			return &stats[i]
		}
	}

	return nil
}

func trafficView(up, down, limit int64) TrafficView {
	used := up + down
	view := TrafficView{
		Up:                  up,
		Down:                down,
		TotalUsed:           used,
		UpFormatted:         FormatBytes(up),
		DownFormatted:       FormatBytes(down),
		TotalUsedFormatted:  FormatBytes(used),
		TotalLimit:          limit,
		TotalLimitFormatted: formatLimit(limit),
	}
	if limit > 0 {
		view.PercentUsed = math.Min(100, math.Round(float64(used)/float64(limit)*1000)/10)
	}

	return view
}

// ExpiryOf describes a panel expiry: 0 never expires, a negative value is a
// duration that starts counting at first use, and a positive one is a date.
func ExpiryOf(expiryTime int64, now time.Time) Expiry {
	switch {
	case expiryTime < 0:
		duration := -expiryTime

		return Expiry{Type: "after_first_use", DurationMs: duration, DurationDays: duration / int64(24*time.Hour/time.Millisecond)}
	case expiryTime > 0:
		at := time.UnixMilli(expiryTime).UTC()
		expiry := Expiry{Type: "fixed", Date: &at, IsExpired: !at.After(now)}
		if !expiry.IsExpired {
			expiry.RemainingDays = int64(at.Sub(now) / (24 * time.Hour))
		}

		return expiry
	}

	return Expiry{Type: "unlimited"}
}

func FormatBytes(bytes int64) string {
	if bytes <= 0 {
		return "0 B"
	}

	units := []string{"B", "KB", "MB", "GB", "TB", "PB"}
	value := float64(bytes)
	i := 0
	for value >= 1024 && i < len(units)-1 {
		value /= 1024
		i++
	}

	return formatFixed(value, 2) + " " + units[i]
}

func formatLimit(bytes int64) string {
	if bytes <= 0 {
		return "Unlimited"
	}

	return FormatBytes(bytes)
}

// decodedJSON unwraps settings that older panels sent as a JSON-encoded string...
func decodedJSON(value jsontext.Value) jsontext.Value {
	if len(value) == 0 {
		return jsontext.Value("null")
	}
	if value.Kind() != '"' {
		return value
	}

	var inner string
	if err := json.Unmarshal(value, &inner); err != nil || !jsontext.Value(inner).IsValid() {
		return jsontext.Value("null")
	}

	return jsontext.Value(inner)
}

func formatFixed(value float64, places int) string {
	return strconv.FormatFloat(value, 'f', places, 64)
}
