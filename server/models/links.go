package models

import "time"

// ClientLink ties one 3x-ui client to the customer who pays for it. The
// panel's record ID survives renames, credential changes and inbound moves,
// so it is the key; the email is kept because the panel's API addresses
// clients by it.
type ClientLink struct {
	ID            string  `json:"id" db:",uuid"`
	PanelClientID int64   `json:"clientId" db:"panel_client_id"`
	PanelEmail    string  `json:"email" db:"panel_email"`
	CustomerID    *string `json:"customerId" db:"customer_id"`
	// PanelSubID and PanelCredential (a SHA-256 of the UUID, password or auth)
	// tell a renamed client from a new one that was given a deleted client's
	// record ID. Empty on links made before they were kept.
	PanelSubID      string    `json:"-" db:"panel_sub_id"`
	PanelCredential string    `json:"-" db:"panel_credential"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt"`

	Customer *Customer `json:"customer,omitzero" model:"belongs_to"`
}

// Settings the one-off copy of the old services links keeps.
const (
	SettingLegacyLinksCopied = "client_links.legacy_copied"
	SettingLegacyLinksReport = "client_links.legacy_report"
)
