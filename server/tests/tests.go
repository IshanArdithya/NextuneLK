package tests

import (
	"testing"

	"go.laravel.com/laraveltest"

	"app/bootstrap"
)

func New(t testing.TB, with ...laraveltest.Option) *laraveltest.Client {
	with = append([]laraveltest.Option{
		laraveltest.Env(map[string]string{
			"APP_ENV":               "testing",
			"APP_DEBUG":             "true",
			"BCRYPT_ROUNDS":         "4",
			"CACHE_STORE":           "memory",
			"OTEL_SDK_DISABLED":     "true",
			"SESSION_DRIVER":        "memory",
			"XUI_WEB_URL":           PanelURL,
			"XUI_API_TOKEN":         PanelToken,
			"SYNC_INTERVAL_SECONDS": "0",
		}),
		laraveltest.RefreshDatabase,
	}, with...)

	return laraveltest.New(t, bootstrap.Options(), with...)
}
