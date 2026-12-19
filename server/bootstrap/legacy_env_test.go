package bootstrap

import (
	"os"
	"strings"
	"testing"
)

func TestTheOldNodeEnvFileStillStartsTheServer(t *testing.T) {
	for _, name := range []string{"APP_URL", "SERVER_PORT", "APP_KEY"} {
		t.Setenv(name, "")
	}
	t.Setenv("FRONTEND_URL", "https://app.nextune.live")
	t.Setenv("PORT", "8001")
	t.Setenv("BETTER_AUTH_SECRET", "old-secret")
	t.Setenv("DATABASE_URL", "postgresql://u:p@db:5432/nextunedb?schema=public")

	AdoptLegacyEnv()

	if got := getenv(t, "APP_URL"); got != "https://app.nextune.live" {
		t.Errorf("APP_URL = %q", got)
	}
	if got := getenv(t, "SERVER_PORT"); got != "8001" {
		t.Errorf("SERVER_PORT = %q", got)
	}
	if got := getenv(t, "APP_KEY"); !strings.HasPrefix(got, "base64:") || len(got) != len("base64:")+44 {
		t.Errorf("APP_KEY = %q, want a base64 32-byte key", got)
	}
	if got := getenv(t, "DATABASE_URL"); got != "postgresql://u:p@db:5432/nextunedb" {
		t.Errorf("DATABASE_URL = %q", got)
	}
}

func TestNewNamesWinOverLegacyOnes(t *testing.T) {
	t.Setenv("APP_URL", "https://new.example")
	t.Setenv("FRONTEND_URL", "https://old.example")

	AdoptLegacyEnv()

	if got := getenv(t, "APP_URL"); got != "https://new.example" {
		t.Errorf("APP_URL = %q", got)
	}
}

func getenv(t *testing.T, name string) string {
	t.Helper()
	return os.Getenv(name)
}
