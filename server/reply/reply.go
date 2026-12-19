// Package reply writes the JSON envelope the dashboard reads:
// {"success": true, "msg": "...", "obj": ...} and {"success": false, "msg": "..."}.
package reply

import (
	"errors"
	"net/http"

	"go.laravel.com/validation"
	"go.laravel.com/web"
)

func OK(obj any) *web.Response {
	return web.JSON(map[string]any{"success": true, "obj": obj})
}

func Message(msg string, obj any) *web.Response {
	body := map[string]any{"success": true, "msg": msg}
	if obj != nil {
		body["obj"] = obj
	}

	return web.JSON(body)
}

// With answers with extra top-level fields beside the envelope, like pagination...
func With(msg string, fields map[string]any) *web.Response {
	body := map[string]any{"success": true}
	if msg != "" {
		body["msg"] = msg
	}
	for key, value := range fields {
		body[key] = value
	}

	return web.JSON(body)
}

func Fail(status int, msg, code string) *web.Response {
	body := map[string]any{"success": false, "msg": msg, "message": msg}
	if code != "" {
		body["code"] = code
	}

	return web.JSON(body).WithStatus(status)
}

// Error renders any handler error in the envelope, keeping validation details
// under "errors" and hiding server error details outside debug mode.
func Error(r *web.Request, err error) *web.Response {
	status := web.StatusOf(err)
	msg := web.PublicMessage(r, err)
	body := map[string]any{"success": false, "msg": msg, "message": msg}

	if invalid, ok := errors.AsType[*web.InputError](err); ok {
		status = http.StatusUnprocessableEntity
		body["errors"] = invalid.Fields
		if len(invalid.Fields) > 0 && len(invalid.Fields[0].Messages) > 0 {
			body["msg"] = invalid.Fields[0].Messages[0]
		}
	}
	if code := codeFor(status); code != "" {
		body["code"] = code
	}

	return web.JSON(body).WithStatus(status)
}

func codeFor(status int) string {
	switch status {
	case http.StatusUnauthorized:
		return "UNAUTHENTICATED"
	case http.StatusTooManyRequests:
		return "RATE_LIMITED"
	case http.StatusUnprocessableEntity:
		return "VALIDATION_ERROR"
	case http.StatusNotFound:
		return "NOT_FOUND"
	case http.StatusBadGateway, http.StatusServiceUnavailable:
		return "PANEL_UNAVAILABLE"
	}

	return ""
}

// Invalid is a validation error on one field, for checks a form's rules can't
// make, such as a record that disappeared between loading and saving.
func Invalid(field, message string) error {
	return &web.InputError{Fields: validation.Errors{{Field: field, Messages: []string{message}}}}
}
