package models

import "time"

type CustomerStatus string

const (
	CustomerActive    CustomerStatus = "ACTIVE"
	CustomerSuspended CustomerStatus = "SUSPENDED"
	CustomerArchived  CustomerStatus = "ARCHIVED"
)

type ServiceStatus string

const (
	ServiceActive   ServiceStatus = "ACTIVE"
	ServiceDisabled ServiceStatus = "DISABLED"
)

type PaymentStatus string

const (
	PaymentPaid     PaymentStatus = "PAID"
	PaymentUnpaid   PaymentStatus = "UNPAID"
	PaymentRefunded PaymentStatus = "REFUNDED"
)

type Preset struct {
	ID        string    `json:"id" db:",uuid"`
	Name      string    `json:"name"`
	QuotaGB   float64   `json:"quotaGB" db:"quota_gb"`
	Days      int64     `json:"days"`
	Amount    float64   `json:"amount"`
	Currency  string    `json:"currency" db:",default"`
	IsActive  *bool     `json:"isActive" db:",default"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type Customer struct {
	ID        string         `json:"id" db:",uuid"`
	Email     *string        `json:"email"`
	Name      *string        `json:"name"`
	Notes     *string        `json:"notes"`
	Status    CustomerStatus `json:"status" db:",default"`
	CreatedAt time.Time      `json:"createdAt"`
	UpdatedAt time.Time      `json:"updatedAt"`

	ClientLinks []ClientLink `json:"-" model:"has_many"`
	Payments    []Payment    `json:"payments,omitzero" model:"has_many"`
}

// DisplayName is how a customer is named on payments and in the dashboard...
func (c Customer) DisplayName() *string {
	if c.Name != nil && *c.Name != "" {
		return c.Name
	}

	return c.Email
}

// Service is a row of the pre-client-links table, one per (client, inbound).
// Only the one-off legacy copy reads it; the table is kept for rollback.
type Service struct {
	ID         string        `json:"id" db:",uuid"`
	XuiID      string        `json:"xuiId" db:"xui_id"`
	XuiEmail   string        `json:"xuiEmail" db:"xui_email"`
	InboundID  int64         `json:"inboundId" db:"inbound_id"`
	CustomerID *string       `json:"customerId" db:"customer_id"`
	Status     ServiceStatus `json:"status" db:",default"`
	CreatedAt  time.Time     `json:"createdAt"`
	UpdatedAt  time.Time     `json:"updatedAt"`

	Customer *Customer `json:"customer,omitzero" model:"belongs_to"`
}

type Payment struct {
	ID            string        `json:"id" db:",uuid"`
	CustomerID    *string       `json:"customerId" db:"customer_id"`
	CustomerEmail *string       `json:"customerEmail" db:"customer_email"`
	CustomerName  *string       `json:"customerName" db:"customer_name"`
	ClientLinkID  *string       `json:"clientLinkId" db:"client_link_id"`
	ClientEmail   *string       `json:"clientEmail" db:"client_email"`
	InboundID     int64         `json:"inboundId" db:"inbound_id"`
	QuotaGB       *float64      `json:"quotaGB" db:"quota_gb"`
	AmountPaid    float64       `json:"amountPaid" db:"amount_paid"`
	Currency      string        `json:"currency" db:",default"`
	PaymentDate   *time.Time    `json:"paymentDate" db:"payment_date"`
	Status        PaymentStatus `json:"status" db:",default"`
	CycleStart    *time.Time    `json:"cycleStart" db:"cycle_start"`
	CycleEnd      *time.Time    `json:"cycleEnd" db:"cycle_end"`
	IsNewClient   bool          `json:"isNewClient" db:"is_new_client"`
	Notes         *string       `json:"notes"`
	PresetID      *string       `json:"presetId" db:"preset_id"`
	CreatedAt     time.Time     `json:"createdAt"`
	UpdatedAt     time.Time     `json:"updatedAt"`

	Preset   *Preset   `json:"preset,omitzero" model:"belongs_to"`
	Customer *Customer `json:"customer,omitzero" model:"belongs_to"`
}
