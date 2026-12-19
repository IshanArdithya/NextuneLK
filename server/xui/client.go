// Package xui talks to the 3x-ui panel's REST API (v3.12+), authenticating with
// a Bearer API token from the panel's Settings → Security → API Tokens.
package xui

import (
	"context"
	"encoding/json/jsontext"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"go.laravel.com/httpclient"
	"go.laravel.com/web"
)

const BytesPerGB = 1 << 30

type Client struct {
	baseURL string
	token   string
	timeout time.Duration
}

func NewClient(baseURL, token string, timeout time.Duration) *Client {
	return &Client{
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		token:   strings.TrimSpace(token),
		timeout: timeout,
	}
}

func (c *Client) Configured() bool {
	return c.baseURL != "" && c.token != ""
}

func (c *Client) Inbounds(ctx context.Context) ([]Inbound, error) {
	return call[[]Inbound](ctx, c, http.MethodGet, "/panel/api/inbounds/list", nil)
}

func (c *Client) Clients(ctx context.Context) ([]ClientRecord, error) {
	return call[[]ClientRecord](ctx, c, http.MethodGet, "/panel/api/clients/list", nil)
}

func (c *Client) Client(ctx context.Context, email string) (*ClientRecord, error) {
	detail, err := call[*clientDetail](ctx, c, http.MethodGet, "/panel/api/clients/get/{email}", nil, "email", email)
	if err != nil || detail == nil {
		return nil, err
	}

	return detail.record(), nil
}

// ClientBySubID answers the first client using subID; the panel lists every
// client that shares it.
func (c *Client) ClientBySubID(ctx context.Context, subID string) (*ClientRecord, error) {
	details, err := call[[]clientDetail](ctx, c, http.MethodGet, "/panel/api/clients/get/subId/{subId}", nil, "subId", subID)
	if err != nil || len(details) == 0 {
		return nil, err
	}

	return details[0].record(), nil
}

func (c *Client) Traffic(ctx context.Context, email string) (*Traffic, error) {
	return call[*Traffic](ctx, c, http.MethodGet, "/panel/api/clients/traffic/{email}", nil, "email", email)
}

func (c *Client) Links(ctx context.Context, email string) ([]string, error) {
	return call[[]string](ctx, c, http.MethodGet, "/panel/api/clients/links/{email}", nil, "email", email)
}

func (c *Client) Onlines(ctx context.Context) ([]string, error) {
	return call[[]string](ctx, c, http.MethodPost, "/panel/api/clients/onlines", nil)
}

func (c *Client) LastOnline(ctx context.Context) (map[string]int64, error) {
	return call[map[string]int64](ctx, c, http.MethodPost, "/panel/api/clients/lastOnline", nil)
}

func (c *Client) ServerStatus(ctx context.Context) (*ServerStatus, error) {
	return call[*ServerStatus](ctx, c, http.MethodGet, "/panel/api/server/status", nil)
}

// AddClient creates a client and attaches it to inboundIDs; the panel generates
// the per-protocol secret (uuid or password) when the payload leaves it out.
func (c *Client) AddClient(ctx context.Context, client ClientPayload, inboundIDs []int64) error {
	body := map[string]any{"client": client, "inboundIds": inboundIDs}
	_, err := call[jsontext.Value](ctx, c, http.MethodPost, "/panel/api/clients/add", body)

	return err
}

// UpdateClient sends only the fields set in changes; the panel keeps the rest.
func (c *Client) UpdateClient(ctx context.Context, email string, changes map[string]any) error {
	_, err := call[jsontext.Value](ctx, c, http.MethodPost, "/panel/api/clients/update/{email}", changes, "email", email)

	return err
}

func (c *Client) DeleteClient(ctx context.Context, email string) error {
	_, err := call[jsontext.Value](ctx, c, http.MethodPost, "/panel/api/clients/del/{email}", nil, "email", email)

	return err
}

func (c *Client) ResetTraffic(ctx context.Context, email string) error {
	_, err := call[jsontext.Value](ctx, c, http.MethodPost, "/panel/api/clients/resetTraffic/{email}", nil, "email", email)

	return err
}

type envelope[T any] struct {
	Success bool   `json:"success"`
	Msg     string `json:"msg"`
	Obj     T      `json:"obj"`
}

func call[T any](ctx context.Context, c *Client, method, path string, body any, params ...any) (T, error) {
	var zero T
	if !c.Configured() {
		return zero, &web.Error{Status: http.StatusServiceUnavailable, Message: "The 3x-ui panel is not configured. Set XUI_WEB_URL and XUI_API_TOKEN."}
	}

	req := httpclient.Token(c.token).AcceptJSON().Timeout(c.timeout).
		URLParameters(append([]any{"base", c.baseURL}, params...)...)
	if body != nil {
		req = req.JSON(body)
	}

	res, err := req.Send(ctx, method, "{+base}"+path)
	if err != nil {
		slog.ErrorContext(ctx, "3x-ui request failed", "path", path, "error", err)

		return zero, unavailable("Could not reach the 3x-ui panel. Check XUI_WEB_URL and that the panel is running.")
	}

	if res.Status == http.StatusUnauthorized || res.Status == http.StatusForbidden {
		return zero, unavailable("The 3x-ui panel rejected the API token. Check XUI_API_TOKEN.")
	}
	if strings.Contains(res.Header.Get("Content-Type"), "text/html") || strings.HasPrefix(strings.TrimSpace(res.Text()), "<") {
		return zero, unavailable("The 3x-ui panel answered with a web page instead of JSON. Check XUI_WEB_URL (including the panel's base path) and XUI_API_TOKEN.")
	}
	if res.Status == http.StatusNotFound {
		return zero, unavailable("The 3x-ui panel has no " + path + " endpoint. Update the panel to v3.12 or newer.")
	}
	if res.Failed() {
		slog.ErrorContext(ctx, "3x-ui request returned an error status", "path", path, "status", res.Status, "body", truncate(redact(res.Text()), 300))

		return zero, unavailable(fmt.Sprintf("The 3x-ui panel returned HTTP %d.", res.Status))
	}

	reply, err := res.JSON[envelope[T]]()
	if err != nil {
		slog.ErrorContext(ctx, "3x-ui response did not decode", "path", path, "error", err, "body", truncate(redact(res.Text()), 300))

		return zero, unavailable("The 3x-ui panel sent a response this version does not understand. Is the panel v3.12 or newer?")
	}
	if !reply.Success {
		return zero, &RejectedError{Message: strings.TrimSpace(reply.Msg)}
	}

	return reply.Obj, nil
}

// RejectedError is the panel saying no (success:false), such as a duplicate email...
type RejectedError struct {
	Message string
}

func (e *RejectedError) Error() string {
	if e.Message == "" {
		return "The 3x-ui panel rejected the request."
	}

	return e.Message
}

func (e *RejectedError) StatusCode() int {
	return http.StatusUnprocessableEntity
}

func IsRejected(err error) bool {
	var rejected *RejectedError

	return errors.As(err, &rejected)
}

func unavailable(message string) error {
	return &web.Error{Status: http.StatusBadGateway, Message: message}
}

// secrets matches client credentials in a panel response, so a logged body
// never carries them.
var secrets = regexp.MustCompile(`"(uuid|password|auth|secret|privateKey|preSharedKey)"\s*:\s*"[^"]*"`)

func redact(body string) string {
	return secrets.ReplaceAllString(body, `"$1":"[redacted]"`)
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}

	return s[:n] + "…"
}
