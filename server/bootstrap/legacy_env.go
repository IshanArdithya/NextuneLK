package bootstrap

import (
	"crypto/sha256"
	"encoding/base64"
	"net/url"
	"os"
)

// AdoptLegacyEnv lets the server start from the env file the old Node backend
// used, so a deploy doesn't need the file rewritten first: it maps the old
// names onto the ones Laravel reads and drops Prisma's ?schema= parameter,
// which PostgreSQL would reject as an unknown setting. Variables already set
// under the new names win.
func AdoptLegacyEnv() {
	setIfEmpty("APP_URL", os.Getenv("FRONTEND_URL"))
	setIfEmpty("SERVER_PORT", os.Getenv("PORT"))
	if secret := os.Getenv("BETTER_AUTH_SECRET"); secret != "" {
		key := sha256.Sum256([]byte("nextune-app-key:" + secret))
		setIfEmpty("APP_KEY", "base64:"+base64.StdEncoding.EncodeToString(key[:]))
	}

	if raw := os.Getenv("DATABASE_URL"); raw != "" {
		if u, err := url.Parse(raw); err == nil && u.Query().Has("schema") {
			query := u.Query()
			query.Del("schema")
			u.RawQuery = query.Encode()
			os.Setenv("DATABASE_URL", u.String())
		}
	}
}

func setIfEmpty(name, value string) {
	if value != "" && os.Getenv(name) == "" {
		os.Setenv(name, value)
	}
}
