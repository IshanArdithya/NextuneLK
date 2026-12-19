package tests

import (
	"encoding/json/v2"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"

	"go.laravel.com/httpclienttest"
	"go.laravel.com/laraveltest"

	"app/xui"
)

const (
	PanelURL   = "http://panel.test/secret"
	PanelToken = "test-token"
)

// Panel is an in-memory 3x-ui v3.12 panel that answers the client API the
// way the real one does, so tests can drive the dashboard end to end. Each
// client gets a record ID that stays through edits; a client deleted and
// added again gets a new one.
type Panel struct {
	*httpclienttest.Fake

	mu       sync.Mutex
	Clients  []xui.ClientRecord
	Inbounds []xui.Inbound
	Online   []string
	// Updates records each update body by client email, as the panel got it.
	Updates map[string][]map[string]any
	// Resets lists the emails whose traffic was reset.
	Resets []string
	nextID int64
}

func FakePanel(client *laraveltest.Client) *Panel {
	p := &Panel{
		Inbounds: []xui.Inbound{{ID: 1, Remark: "vless-main", Protocol: "vless", Port: 443, Enable: true}, {ID: 2, Remark: "trojan-backup", Protocol: "trojan", Port: 8443, Enable: true}},
		Updates:  map[string][]map[string]any{},
		nextID:   100,
	}
	p.Fake = httpclienttest.New(client).Respond("panel.test/*", httpclienttest.AnswerFunc(p.answer))

	return p
}

func (p *Panel) AddRecord(record xui.ClientRecord) {
	p.mu.Lock()
	defer p.mu.Unlock()

	p.nextID++
	if record.ID == 0 {
		record.ID = p.nextID
	}
	p.Clients = append(p.Clients, record)
}

// Remove deletes a client as an admin would in the panel itself.
func (p *Panel) Remove(email string) {
	p.mu.Lock()
	defer p.mu.Unlock()

	p.Clients = slices.DeleteFunc(p.Clients, func(c xui.ClientRecord) bool { return c.Email == email })
}

func (p *Panel) Find(email string) *xui.ClientRecord {
	p.mu.Lock()
	defer p.mu.Unlock()

	return p.find(email)
}

func (p *Panel) find(email string) *xui.ClientRecord {
	for i := range p.Clients {
		if p.Clients[i].Email == email {
			return &p.Clients[i]
		}
	}

	return nil
}

func (p *Panel) answer(req *httpclienttest.Request) httpclienttest.Answer {
	p.mu.Lock()
	defer p.mu.Unlock()

	if !req.HasHeader("Authorization", "Bearer "+PanelToken) {
		return httpclienttest.Status(http.StatusUnauthorized)
	}

	u, _ := url.Parse(req.URL)
	path := strings.TrimPrefix(u.Path, "/secret/panel/api")
	action, email, _ := strings.Cut(strings.TrimPrefix(path, "/clients/"), "/")
	email, _ = url.PathUnescape(email)

	switch {
	case path == "/inbounds/list":
		return ok(p.Inbounds)
	case path == "/server/status":
		return ok(map[string]any{"cpu": 3.5, "xray": map[string]any{"state": "running", "version": "25.10.1"}})
	case path == "/clients/list":
		return ok(p.Clients)
	case path == "/clients/onlines":
		return ok(p.Online)
	case path == "/clients/lastOnline":
		return ok(map[string]int64{})
	case action == "get" && strings.HasPrefix(email, "subId/"):
		for _, c := range p.Clients {
			if c.SubID != "" && c.SubID == strings.TrimPrefix(email, "subId/") {
				return ok([]any{detail(c)})
			}
		}

		return fail("Obtain (record not found)")
	case action == "get":
		if c := p.find(email); c != nil {
			return ok(detail(*c))
		}

		return fail("Obtain (record not found)")
	case action == "links":
		if c := p.find(email); c != nil {
			return ok([]string{"vless://" + c.UUID + "@vpn.test:443?type=tcp&security=reality#" + c.Email})
		}

		return fail("client not found")
	case action == "traffic":
		if c := p.find(email); c != nil {
			return ok(xui.Traffic{Email: c.Email, Enable: c.Enable, Up: 1 << 30, Down: 3 << 30, Total: c.TotalGB, ExpiryTime: c.ExpiryTime})
		}

		return ok(nil)
	case action == "add":
		var body struct {
			Client     xui.ClientRecord `json:"client"`
			InboundIDs []int64          `json:"inboundIds"`
		}
		if err := json.Unmarshal(req.Body, &body); err != nil {
			return fail(err.Error())
		}
		if p.find(body.Client.Email) != nil {
			return fail("email already exists")
		}
		p.nextID++
		body.Client.ID = p.nextID
		body.Client.UUID = "uuid-" + body.Client.Email
		body.Client.InboundIDs = body.InboundIDs
		p.Clients = append(p.Clients, body.Client)

		return ok(nil)
	case action == "update":
		c := p.find(email)
		if c == nil {
			return fail("client not found")
		}
		changes := req.Data()
		p.Updates[email] = append(p.Updates[email], changes)
		merged, _ := json.Marshal(c)
		var fields map[string]any
		_ = json.Unmarshal(merged, &fields)
		for key, value := range changes {
			fields[key] = value
		}
		merged, _ = json.Marshal(fields)
		_ = json.Unmarshal(merged, c)

		return ok(nil)
	case action == "del":
		before := len(p.Clients)
		p.Clients = slices.DeleteFunc(p.Clients, func(c xui.ClientRecord) bool { return c.Email == email })
		if len(p.Clients) == before {
			return fail("client not found")
		}

		return ok(nil)
	case action == "resetTraffic":
		p.Resets = append(p.Resets, email)

		return ok(nil)
	}

	return httpclienttest.Status(http.StatusNotFound)
}

// detail wraps a client the way the panel's /clients/get endpoints do, with
// the inbound IDs beside the record rather than in it.
func detail(c xui.ClientRecord) map[string]any {
	inboundIDs := c.InboundIDs
	c.InboundIDs = nil

	return map[string]any{"client": c, "inboundIds": inboundIDs, "usedTraffic": 0, "externalLinks": []string{}, "tunnelAllowedIPs": map[string]any{}}
}

func ok(obj any) httpclienttest.Answer {
	return httpclienttest.JSON(map[string]any{"success": true, "msg": "", "obj": obj})
}

func fail(msg string) httpclienttest.Answer {
	return httpclienttest.JSON(map[string]any{"success": false, "msg": msg, "obj": nil})
}
