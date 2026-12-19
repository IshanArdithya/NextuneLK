package actions

import (
	"cmp"
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strings"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/models"
	"app/reply"
	"app/services"
	"app/xui"
)

const dayMs = int64(24 * time.Hour / time.Millisecond)

// Plan is a client's quota and expiry as the dashboard enters them.
type Plan struct {
	TotalGB float64
	// ExpiryTime is unix milliseconds, or 0 for no fixed date.
	ExpiryTime int64
	// StartAfterFirstUseDays, when positive, replaces ExpiryTime with a
	// countdown that starts on the client's first connection.
	StartAfterFirstUseDays int64
}

func (p Plan) PanelExpiry() int64 {
	if p.StartAfterFirstUseDays > 0 {
		return -p.StartAfterFirstUseDays * dayMs
	}

	return max(p.ExpiryTime, 0)
}

func (p Plan) PanelTotal() int64 {
	return int64(math.Round(p.TotalGB * xui.BytesPerGB))
}

func (p Plan) CycleEnd() *time.Time {
	if expiry := p.PanelExpiry(); expiry > 0 {
		at := time.UnixMilli(expiry).UTC()

		return &at
	}

	return nil
}

// CustomerChoice says which customer a new client belongs to.
type CustomerChoice struct {
	// Action is "link" (an existing customer), "create" or "skip".
	Action string
	ID     string
	Name   string
	Email  string
}

type PaymentInput struct {
	AmountPaid float64
	Paid       bool
	Notes      string
	PresetID   string
}

type NewClient struct {
	Email      string
	InboundIDs []int64
	Enable     bool
	LimitIP    int64
	Flow       string
	Comment    string
	TgID       int64
	Plan       Plan
	Customer   CustomerChoice
	Payment    PaymentInput
}

type AddedClient struct {
	// ClientID is the panel's record ID; XuiID the client's credential.
	ClientID   int64   `json:"clientId"`
	XuiID      string  `json:"xuiId"`
	SubID      string  `json:"subId"`
	LinkID     string  `json:"linkId"`
	CustomerID *string `json:"customerId"`
	PaymentID  *string `json:"paymentId"`
}

// AddClient creates the client on the panel, then records its link, its
// customer and the first payment. Everything that can be checked locally is
// checked first, so a bad customer or preset never leaves a client behind.
func AddClient(ctx context.Context, in NewClient) (AddedClient, error) {
	customer, err := resolveCustomer(ctx, in.Customer)
	if err != nil {
		return AddedClient{}, err
	}
	preset, err := findPreset(ctx, in.Payment.PresetID)
	if err != nil {
		return AddedClient{}, err
	}

	panel := services.From(ctx).Panel
	subID := randomHex(8)
	err = panel.AddClient(ctx, xui.ClientPayload{
		Email:      in.Email,
		Enable:     in.Enable,
		LimitIP:    in.LimitIP,
		TotalGB:    in.Plan.PanelTotal(),
		ExpiryTime: in.Plan.PanelExpiry(),
		SubID:      subID,
		Flow:       in.Flow,
		Comment:    in.Comment,
		TgID:       in.TgID,
	}, in.InboundIDs)
	if err != nil {
		return AddedClient{}, err
	}

	created, err := panel.Client(ctx, in.Email)
	if err != nil {
		return AddedClient{}, fmt.Errorf("the client was created on the panel but could not be read back: %w", err)
	}
	if created == nil || created.ID <= 0 {
		return AddedClient{}, web.Errorf(http.StatusBadGateway, "The client was created on the panel, but the panel did not return its ID. Run a sync to pick it up.")
	}

	result := AddedClient{ClientID: created.ID, XuiID: created.Identity(), SubID: cmp.Or(created.SubID, subID)}
	err = db.Transaction(ctx, func(ctx context.Context) error {
		if customer == nil && in.Customer.Action == "create" {
			customer = &models.Customer{Name: nonEmpty(in.Customer.Name, in.Email), Email: nonEmpty(in.Customer.Email, "")}
			if err := model.Create(ctx, customer); err != nil {
				return err
			}
		}
		if customer != nil {
			result.CustomerID = &customer.ID
		}

		record := *created
		record.SubID = result.SubID
		link, err := saveLink(ctx, record, result.CustomerID)
		if err != nil {
			return err
		}
		result.LinkID = link.ID

		if customer == nil {
			return nil
		}

		payment := newPayment(ctx, customer, in.InboundIDs[0], in.Plan, in.Payment, preset, true)
		payment.ClientLinkID, payment.ClientEmail = &link.ID, &link.PanelEmail
		if err := model.Create(ctx, &payment); err != nil {
			return err
		}
		result.PaymentID = &payment.ID

		return nil
	})
	if err != nil {
		slog.ErrorContext(ctx, "client added on the panel but not recorded", "email", in.Email, "error", err)

		return result, fmt.Errorf("the client was created on the panel but saving it here failed (the next sync will track it): %w", err)
	}

	return result, nil
}

// ClientChanges holds the fields an edit sent; nil fields stay as they are.
type ClientChanges struct {
	Email   *string
	Enable  *bool
	LimitIP *int64
	Flow    *string
	Comment *string
	TgID    *int64
	SubID   *string
	Reset   *int64
	TotalGB *float64
	// Expiry is the plan whose expiry (fixed date or days after first use)
	// replaces the client's; its quota is ignored in favor of TotalGB.
	Expiry *Plan
}

// UpdateClient sends only the changed fields to the panel, so an edit never
// resets settings the dashboard didn't show, and follows a rename on the link.
func UpdateClient(ctx context.Context, email string, changes ClientChanges) error {
	values := map[string]any{}
	if changes.Email != nil && *changes.Email != email {
		values["email"] = *changes.Email
	}
	setIf(values, "enable", changes.Enable)
	setIf(values, "limitIp", changes.LimitIP)
	setIf(values, "flow", changes.Flow)
	setIf(values, "comment", changes.Comment)
	setIf(values, "tgId", changes.TgID)
	setIf(values, "reset", changes.Reset)
	if changes.SubID != nil && *changes.SubID != "" {
		values["subId"] = *changes.SubID
	}
	if changes.TotalGB != nil {
		values["totalGB"] = Plan{TotalGB: *changes.TotalGB}.PanelTotal()
	}
	if changes.Expiry != nil {
		values["expiryTime"] = changes.Expiry.PanelExpiry()
	}
	if len(values) == 0 {
		return nil
	}

	if err := services.From(ctx).Panel.UpdateClient(ctx, email, values); err != nil {
		return err
	}

	link := db.Values{}
	if renamed, ok := values["email"].(string); ok {
		link["panel_email"] = renamed
	}
	if subID, ok := values["subId"].(string); ok {
		link["panel_sub_id"] = subID
	}
	if len(link) == 0 {
		return nil
	}
	_, err := model.Query[models.ClientLink]().WhereEq("panel_email", email).Update(ctx, link)

	return err
}

// DeleteClient removes the client from every inbound on the panel and forgets
// its link; its customer and payments stay, the payments keeping its name.
func DeleteClient(ctx context.Context, email string) error {
	if err := services.From(ctx).Panel.DeleteClient(ctx, email); err != nil {
		return err
	}

	_, err := model.Query[models.ClientLink]().WhereEq("panel_email", email).Delete(ctx)

	return err
}

type CycleReset struct {
	Email     string
	InboundID int64
	// Plan, when set, replaces the quota and expiry for the new cycle.
	Plan    *Plan
	Payment PaymentInput
}

// ResetCycle starts a new billing cycle: it zeroes the client's traffic,
// applies the new quota and expiry, re-enables it and bills the customer.
func ResetCycle(ctx context.Context, in CycleReset) (*models.Payment, error) {
	link, err := model.Query[models.ClientLink]().With("customer").WhereEq("panel_email", in.Email).WhereNotNull("customer_id").First(ctx)
	if db.IsNotFound(err) {
		return nil, reply.Invalid("email", "This client is not linked to a customer yet. Link a customer first so the new cycle can be billed.")
	}
	if err != nil {
		return nil, err
	}
	preset, err := findPreset(ctx, in.Payment.PresetID)
	if err != nil {
		return nil, err
	}

	panel := services.From(ctx).Panel
	inboundID := in.InboundID
	if inboundID == 0 {
		client, err := panel.Client(ctx, in.Email)
		if err != nil {
			return nil, err
		}
		if client != nil && len(client.InboundIDs) > 0 {
			inboundID = client.InboundIDs[0]
		}
	}
	if err := panel.ResetTraffic(ctx, in.Email); err != nil {
		return nil, err
	}

	changes := map[string]any{"enable": true}
	if in.Plan != nil {
		changes["expiryTime"] = in.Plan.PanelExpiry()
		if in.Plan.TotalGB > 0 {
			changes["totalGB"] = in.Plan.PanelTotal()
		}
	}
	if err := panel.UpdateClient(ctx, in.Email, changes); err != nil {
		return nil, fmt.Errorf("traffic was reset but the new plan was not applied: %w", err)
	}

	plan := Plan{}
	if in.Plan != nil {
		plan = *in.Plan
	}
	payment := newPayment(ctx, link.Customer, inboundID, plan, in.Payment, preset, false)
	payment.ClientLinkID, payment.ClientEmail = &link.ID, &link.PanelEmail
	payment.Notes = nonEmpty(in.Payment.Notes, "New cycle - traffic reset")
	if err := model.Create(ctx, &payment); err != nil {
		return nil, err
	}

	return &payment, nil
}

// LinkCustomer links a panel client, by its record ID, to a customer,
// creating the customer from an email or a name when no customer matches.
func LinkCustomer(ctx context.Context, clientID int64, choice CustomerChoice) (*models.Customer, *models.ClientLink, error) {
	customer, err := resolveCustomer(ctx, choice)
	if err != nil {
		return nil, nil, err
	}
	link, err := trackedLink(ctx, clientID)
	if err != nil {
		return nil, nil, err
	}

	err = db.Transaction(ctx, func(ctx context.Context) error {
		if customer == nil {
			customer = &models.Customer{Name: nonEmpty(choice.Name, ""), Email: nonEmpty(choice.Email, "")}
			if customer.Name == nil && customer.Email == nil {
				return reply.Invalid("email", "Choose a customer, or give a name or email for a new one.")
			}
			if err := model.Create(ctx, customer); err != nil {
				return err
			}
		}

		return model.Update(ctx, link, db.Values{"customer_id": customer.ID})
	})
	if db.IsNotFound(err) {
		return nil, nil, errUntracked
	}

	return customer, link, err
}

func UnlinkCustomer(ctx context.Context, clientID int64) error {
	link, err := trackedLink(ctx, clientID)
	if err != nil {
		return err
	}

	err = model.Update(ctx, link, db.Values{"customer_id": nil})
	if db.IsNotFound(err) {
		return errUntracked
	}

	return err
}

var errUntracked = web.Errorf(http.StatusNotFound, "This client isn't tracked yet. Run a sync and try again.")

// trackedLink finds a client's link, syncing with the panel once when there
// is none yet, such as for a client added on the panel since the last sync.
func trackedLink(ctx context.Context, clientID int64) (*models.ClientLink, error) {
	link, err := findLink(ctx, clientID)
	if err != nil || link != nil {
		return link, err
	}

	if _, err := SyncPanel(ctx); err != nil {
		return nil, err
	}
	link, err = findLink(ctx, clientID)
	if err != nil {
		return nil, err
	}
	if link == nil {
		return nil, errUntracked
	}

	return link, nil
}

// saveLink links a client we just added on the panel, or takes over its link
// when a sync got there first.
func saveLink(ctx context.Context, client xui.ClientRecord, customerID *string) (*models.ClientLink, error) {
	if err := lockLinks(ctx); err != nil {
		return nil, err
	}
	link, err := findLink(ctx, client.ID)
	if err != nil {
		return nil, err
	}
	if link != nil {
		values := fingerprint(client)
		values["panel_email"] = client.Email
		values["customer_id"] = customerID

		return link, model.Update(ctx, link, values)
	}

	created := newLink(client, customerID)

	return &created, model.Create(ctx, &created)
}

// resolveCustomer finds the customer a choice names: by ID, else by email,
// else by name (case-insensitively). It returns nil when there is none yet.
func resolveCustomer(ctx context.Context, choice CustomerChoice) (*models.Customer, error) {
	if choice.Action == "skip" {
		return nil, nil
	}

	if choice.ID != "" {
		customer, err := model.Find[models.Customer](ctx, choice.ID)
		if db.IsNotFound(err) {
			return nil, reply.Invalid("customerId", "That customer no longer exists.")
		}

		return &customer, err
	}

	if choice.Action == "create" {
		return nil, nil
	}

	for _, lookup := range [][2]string{{"email", choice.Email}, {"name", choice.Name}} {
		column, value := lookup[0], strings.TrimSpace(lookup[1])
		if value == "" {
			continue
		}
		customer, err := model.Query[models.Customer]().WhereLike(column, value, false).First(ctx)
		if err == nil {
			return &customer, nil
		}
		if !db.IsNotFound(err) {
			return nil, err
		}
	}

	if choice.Action == "link" {
		return nil, reply.Invalid("customerId", "No customer matches. Choose one from the list or create a new one.")
	}

	return nil, nil
}

func findPreset(ctx context.Context, id string) (*models.Preset, error) {
	if id == "" {
		return nil, nil
	}

	preset, err := model.Find[models.Preset](ctx, id)
	if db.IsNotFound(err) {
		return nil, reply.Invalid("presetId", "That plan preset no longer exists.")
	}

	return &preset, err
}

func newPayment(ctx context.Context, customer *models.Customer, inboundID int64, plan Plan, in PaymentInput, preset *models.Preset, isNew bool) models.Payment {
	now := date.Now(ctx)
	payment := models.Payment{
		CustomerID:    &customer.ID,
		CustomerEmail: customer.Email,
		CustomerName:  customer.DisplayName(),
		InboundID:     inboundID,
		AmountPaid:    in.AmountPaid,
		Status:        models.PaymentUnpaid,
		CycleStart:    &now,
		CycleEnd:      plan.CycleEnd(),
		IsNewClient:   isNew,
		Notes:         nonEmpty(in.Notes, ""),
	}
	if plan.TotalGB > 0 {
		payment.QuotaGB = &plan.TotalGB
	}
	if in.Paid {
		payment.Status = models.PaymentPaid
		payment.PaymentDate = &now
	}
	if preset != nil {
		payment.PresetID = &preset.ID
		payment.Currency = preset.Currency
		if payment.QuotaGB == nil {
			payment.QuotaGB = &preset.QuotaGB
		}
	}

	return payment
}

func setIf[T any](values map[string]any, key string, value *T) {
	if value != nil {
		values[key] = *value
	}
}

func nonEmpty(value, fallback string) *string {
	value = strings.TrimSpace(value)
	if value == "" {
		value = strings.TrimSpace(fallback)
	}
	if value == "" {
		return nil
	}

	return &value
}

func randomHex(bytes int) string {
	b := make([]byte, bytes)
	_, _ = rand.Read(b)

	return hex.EncodeToString(b)
}
