// Package accounts logs admins in, including those whose password hash still
// comes from the old Node backend, and keeps them on setup until it's done.
package accounts

import (
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"html"
	"net/http"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/model"
	"go.laravel.com/rate"
	"go.laravel.com/web"
	"golang.org/x/crypto/scrypt"
	"golang.org/x/text/unicode/norm"

	"app/models"
	"app/reply"
)

var ErrInvalidCredentials = errors.New("these credentials do not match our records")

var loginLimit = rate.PerMinute(5)

// Login checks the credentials, upgrading a legacy hash to bcrypt on success,
// and logs the admin in. Failed attempts are throttled per email and IP.
func Login(r *web.Request, email, password string, remember bool) (*models.User, error) {
	key := "login:" + email + "|" + r.IP()
	if _, err := rate.Check(r, key, loginLimit); err != nil {
		return nil, err
	}

	user, err := verify(r, email, password)
	if err != nil {
		if errors.Is(err, ErrInvalidCredentials) {
			_ = rate.Hit(r, key, loginLimit)
		}

		return nil, err
	}
	_ = rate.Clear(r, key)

	if err := auth.Login(r, user, remember); err != nil {
		return nil, err
	}

	return user, nil
}

func verify(r *web.Request, email, password string) (*models.User, error) {
	user, err := model.Query[models.User]().WhereEq("email", email).First(r)
	if db.IsNotFound(err) {
		return nil, ErrInvalidCredentials
	}
	if err != nil {
		return nil, err
	}

	if isBcrypt(user.Password) {
		if !hash.Check(password, user.Password) {
			return nil, ErrInvalidCredentials
		}

		return &user, nil
	}

	if !VerifyLegacy(user.Password, password) {
		return nil, ErrInvalidCredentials
	}

	hashed, err := hash.Make(r, password)
	if err != nil {
		return nil, err
	}
	if err := model.Update(r, &user, db.Values{"password": hashed}); err != nil {
		return nil, err
	}

	return &user, nil
}

// VerifyLegacy checks a better-auth scrypt hash ("<salt hex>:<key hex>", with
// the salt's hex text as the salt). The old server HTML-escaped request bodies
// before hashing, so the escaped form of the password is tried as well.
func VerifyLegacy(stored, password string) bool {
	salt, key, ok := strings.Cut(stored, ":")
	if !ok || salt == "" {
		return false
	}
	want, err := hex.DecodeString(key)
	if err != nil || len(want) != 64 {
		return false
	}

	candidates := []string{password}
	if escaped := html.EscapeString(password); escaped != password {
		candidates = append(candidates, strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;").Replace(password), escaped)
	}

	for _, candidate := range candidates {
		got, err := scrypt.Key([]byte(norm.NFKC.String(candidate)), []byte(salt), 16384, 16, 1, 64)
		if err == nil && subtle.ConstantTimeCompare(got, want) == 1 {
			return true
		}
	}

	return false
}

func isBcrypt(hashed string) bool {
	return strings.HasPrefix(hashed, "$2a$") || strings.HasPrefix(hashed, "$2b$") || strings.HasPrefix(hashed, "$2y$")
}

// SetupComplete keeps an admin who still has the seeded credentials out of
// everything but finishing their setup.
type SetupComplete struct{}

func (SetupComplete) Handle(r *web.Request, next web.Next) *web.Response {
	if user := models.CurrentUser(r); user != nil && user.NeedsPasswordChange {
		return reply.Fail(http.StatusForbidden, "Security setup required: set your own email and password before using the dashboard.", "SETUP_REQUIRED")
	}

	return next(r)
}
