// Package rules holds validation rules shared by several forms.
package rules

import (
	"context"
	"net/url"
	"strings"

	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
)

// Slug accepts the lowercase, dash-separated names used in URLs, like
// "netmod-client".
var Slug = rule.Regex(`^[a-z0-9]+(-[a-z0-9]+)*$`).Message("The :attribute may only hold lowercase letters, numbers and single dashes between them.")

// SiteURL accepts an absolute http(s) URL or a path on this site such as
// "/setup/logo.png", and nothing a browser could treat as another origin or
// a script ("//host", "/\host", "javascript:", data URLs).
type SiteURL struct{}

func (SiteURL) Validate(ctx context.Context, field validation.Field) error {
	value := field.String()
	if isSitePath(value) || isWebURL(value) {
		return nil
	}

	return field.Fail("The :attribute must be an http(s) URL or a path starting with /.")
}

func isSitePath(value string) bool {
	return strings.HasPrefix(value, "/") && !strings.HasPrefix(value, "//") && !strings.ContainsAny(value, "\\ \t\r\n")
}

func isWebURL(value string) bool {
	u, err := url.Parse(value)

	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" && !strings.ContainsAny(value, " \t\r\n")
}
