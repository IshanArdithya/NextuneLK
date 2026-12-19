package xui

import (
	"encoding/json/jsontext"
	"strconv"
)

// ClientRecord is one first-class client from /panel/api/clients/list and /get,
// with the inbounds it is attached to and its traffic counters.
type ClientRecord struct {
	ID           int64    `json:"id"`
	Email        string   `json:"email"`
	SubID        string   `json:"subId"`
	UUID         string   `json:"uuid"`
	Password     string   `json:"password"`
	Auth         string   `json:"auth"`
	Flow         string   `json:"flow"`
	LimitIP      int64    `json:"limitIp"`
	LimitHwid    int64    `json:"limitHwid"`
	TotalGB      int64    `json:"totalGB"`
	ExpiryTime   int64    `json:"expiryTime"`
	Enable       bool     `json:"enable"`
	TgID         int64    `json:"tgId"`
	Group        string   `json:"group"`
	Comment      string   `json:"comment"`
	Reset        int64    `json:"reset"`
	ResetDay     int64    `json:"resetDay"`
	ResetWeekday int64    `json:"resetWeekday"`
	ResetMax     int64    `json:"resetMax"`
	CreatedAt    int64    `json:"createdAt"`
	UpdatedAt    int64    `json:"updatedAt"`
	InboundIDs   []int64  `json:"inboundIds"`
	Traffic      *Traffic `json:"traffic"`
}

// Identity is the client's credential: the VLESS/VMess UUID, else the Trojan
// or Shadowsocks password, else the Hysteria auth, else the panel's record ID.
// The old services table keyed clients by it (services.xui_id).
func (c ClientRecord) Identity() string {
	switch {
	case c.UUID != "":
		return c.UUID
	case c.Password != "":
		return c.Password
	case c.Auth != "":
		return c.Auth
	case c.ID != 0:
		return "record-" + strconv.FormatInt(c.ID, 10)
	}

	return ""
}

// clientDetail is how /clients/get/{email} and /clients/get/subId/{subId}
// wrap a client: the record under "client", its inbounds beside it.
type clientDetail struct {
	Client     ClientRecord `json:"client"`
	InboundIDs []int64      `json:"inboundIds"`
}

func (d clientDetail) record() *ClientRecord {
	record := d.Client
	if len(record.InboundIDs) == 0 {
		record.InboundIDs = d.InboundIDs
	}

	return &record
}

type Traffic struct {
	ID         int64  `json:"id"`
	InboundID  int64  `json:"inboundId"`
	Enable     bool   `json:"enable"`
	Email      string `json:"email"`
	UUID       string `json:"uuid"`
	SubID      string `json:"subId"`
	Up         int64  `json:"up"`
	Down       int64  `json:"down"`
	ExpiryTime int64  `json:"expiryTime"`
	Total      int64  `json:"total"`
	Reset      int64  `json:"reset"`
	LastOnline int64  `json:"lastOnline"`
}

type Inbound struct {
	ID             int64          `json:"id"`
	Up             int64          `json:"up"`
	Down           int64          `json:"down"`
	Total          int64          `json:"total"`
	Remark         string         `json:"remark"`
	Enable         bool           `json:"enable"`
	ExpiryTime     int64          `json:"expiryTime"`
	Port           int64          `json:"port"`
	Protocol       string         `json:"protocol"`
	Tag            string         `json:"tag"`
	StreamSettings jsontext.Value `json:"streamSettings"`
	ClientStats    []Traffic      `json:"clientStats"`
}

type ServerStatus struct {
	CPU      float64 `json:"cpu"`
	CPUCores int64   `json:"cpuCores"`
	Mem      Usage   `json:"mem"`
	Disk     Usage   `json:"disk"`
	Xray     struct {
		State    string `json:"state"`
		ErrorMsg string `json:"errorMsg"`
		Version  string `json:"version"`
	} `json:"xray"`
	PanelVersion string    `json:"panelVersion"`
	Uptime       uint64    `json:"uptime"`
	Loads        []float64 `json:"loads"`
	TCPCount     int64     `json:"tcpCount"`
	UDPCount     int64     `json:"udpCount"`
	NetIO        struct {
		Up   uint64 `json:"up"`
		Down uint64 `json:"down"`
	} `json:"netIO"`
	NetTraffic struct {
		Sent uint64 `json:"sent"`
		Recv uint64 `json:"recv"`
	} `json:"netTraffic"`
}

type Usage struct {
	Current uint64 `json:"current"`
	Total   uint64 `json:"total"`
}

// ClientPayload is the body for creating a client. Totals are bytes and expiry
// is unix milliseconds; a negative expiry counts down from first use.
type ClientPayload struct {
	Email      string `json:"email"`
	Enable     bool   `json:"enable"`
	LimitIP    int64  `json:"limitIp"`
	TotalGB    int64  `json:"totalGB"`
	ExpiryTime int64  `json:"expiryTime"`
	SubID      string `json:"subId"`
	Flow       string `json:"flow,omitempty"`
	Comment    string `json:"comment"`
	TgID       int64  `json:"tgId"`
	Reset      int64  `json:"reset"`
}
