package actions

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log/slog"
	"slices"

	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/models"
	"app/services"
	"app/xui"
)

// LinkSyncResult counts what a panel sync changed.
type LinkSyncResult struct {
	Created int `json:"created"`
	Updated int `json:"updated"`
	Rekeyed int `json:"rekeyed"`
	Removed int `json:"removed"`
	// RemovalsHeld counts links that would have been removed, kept because
	// so many at once looks like a panel problem rather than real deletions.
	RemovalsHeld int  `json:"removalsHeld"`
	Skipped      bool `json:"skipped"`
}

// DescribeSync says what a sync changed, for the dashboard and the console.
func DescribeSync(result LinkSyncResult) string {
	msg := fmt.Sprintf("Synced with the panel: %d added, %d updated, %d re-keyed, %d removed.", result.Created, result.Updated, result.Rekeyed, result.Removed)
	if result.RemovalsHeld > 0 {
		msg += fmt.Sprintf(" %d links whose clients are gone were kept, because that many at once looks like a panel problem.", result.RemovalsHeld)
	}

	return msg
}

// SyncPanel fetches the panel's clients and brings the client links in step with them.
func SyncPanel(ctx context.Context) (LinkSyncResult, error) {
	clients, err := services.From(ctx).Panel.Clients(ctx)
	if err != nil {
		return LinkSyncResult{}, err
	}

	return SyncLinks(ctx, clients)
}

// SyncLinks keeps one link per panel client, keyed by the panel's record ID:
// it follows renames, re-keys links whose client came back under a new ID
// with the same name, removes links whose client is gone and adds links for
// new clients. The first sync after deploy also copies the customers of the
// old services rows (see CopyLegacyLinks).
func SyncLinks(ctx context.Context, clients []xui.ClientRecord) (LinkSyncResult, error) {
	defer services.From(ctx).Sync.Ran(date.Now(ctx))

	return db.TransactionValue(ctx, func(ctx context.Context) (LinkSyncResult, error) {
		result, err := reconcileLinks(ctx, clients)
		if err != nil || result.Skipped || len(identified(clients)) == 0 {
			return result, err
		}

		copied, err := LegacyLinksCopied(ctx)
		if err != nil || copied {
			return result, err
		}
		if _, err := applyLegacyCopy(ctx, clients); err != nil {
			return result, fmt.Errorf("copy the old services links: %w", err)
		}

		return result, nil
	})
}

// reconcileLinks does the work of SyncLinks inside the caller's transaction.
func reconcileLinks(ctx context.Context, clients []xui.ClientRecord) (LinkSyncResult, error) {
	var result LinkSyncResult
	if err := lockLinks(ctx); err != nil {
		return result, err
	}
	links, err := model.Query[models.ClientLink]().LockForUpdate().Get(ctx)
	if err != nil {
		return result, err
	}

	panel := identified(clients)
	// An empty answer while we track clients is far more likely a panel
	// hiccup than every client being deleted at once, so keep the links...
	if len(panel) == 0 {
		if len(links) > 0 {
			slog.WarnContext(ctx, "panel sync skipped: the panel listed no clients", "links", len(links))
			result.Skipped = true
		}

		return result, nil
	}

	byID := make(map[int64]xui.ClientRecord, len(panel))
	for _, client := range panel {
		byID[client.ID] = client
	}
	linked := map[int64]bool{}
	var orphans []models.ClientLink
	// replaced are links whose record ID the panel gave to a different client.
	replaced := map[string]bool{}
	for i := range links {
		link := &links[i]
		client, ok := byID[link.PanelClientID]
		if !ok || !sameClient(*link, client) {
			if ok {
				replaced[link.ID] = true
			}
			orphans = append(orphans, *link)

			continue
		}
		linked[client.ID] = true
		values := fingerprint(client)
		if !fingerprintChanged(*link, client) {
			values = db.Values{}
		}
		if link.PanelEmail != client.Email {
			values["panel_email"] = client.Email
			result.Updated++
		}
		if len(values) > 0 {
			if err := model.Update(ctx, link, values); err != nil {
				return result, fmt.Errorf("follow the changes of client %d: %w", client.ID, err)
			}
		}
	}

	unlinkedByEmail := map[string]xui.ClientRecord{}
	for _, client := range panel {
		if _, taken := unlinkedByEmail[client.Email]; !linked[client.ID] && !taken {
			unlinkedByEmail[client.Email] = client
		}
	}
	type rekey struct {
		link   models.ClientLink
		client xui.ClientRecord
	}
	var rekeys []rekey
	var removals []models.ClientLink
	for _, link := range orphans {
		client, ok := unlinkedByEmail[link.PanelEmail]
		if !ok {
			removals = append(removals, link)

			continue
		}
		rekeys = append(rekeys, rekey{link, client})
		delete(unlinkedByEmail, link.PanelEmail)
		linked[client.ID] = true
	}

	// A link whose ID now belongs to another client must go before that ID is
	// re-keyed or linked again, whatever the mass-removal guard says: its
	// client is certainly gone.
	removals = slices.DeleteFunc(removals, func(link models.ClientLink) bool {
		if !replaced[link.ID] {
			return false
		}
		if err := model.Delete(ctx, &link); err != nil {
			slog.ErrorContext(ctx, "panel sync could not remove a link whose ID was reused", "email", link.PanelEmail, "error", err)

			return false
		}
		slog.InfoContext(ctx, "panel sync removed a link: the panel gave its record ID to a new client", "email", link.PanelEmail, "id", link.PanelClientID)
		result.Removed++

		return true
	})

	for _, r := range rekeys {
		values := fingerprint(r.client)
		values["panel_client_id"] = r.client.ID
		if err := model.Update(ctx, &r.link, values); err != nil {
			return result, fmt.Errorf("re-key the link of %s: %w", r.link.PanelEmail, err)
		}
		slog.InfoContext(ctx, "panel sync re-keyed a link: the client came back under a new ID", "email", r.link.PanelEmail, "id", r.client.ID)
		result.Rekeyed++
	}

	if len(removals) > max(5, len(links)/2) {
		slog.WarnContext(ctx, "panel sync kept links whose clients are gone: too many at once", "removals", len(removals), "links", len(links))
		result.RemovalsHeld = len(removals)
	} else {
		for _, link := range removals {
			if err := model.Delete(ctx, &link); err != nil {
				return result, fmt.Errorf("remove the link of %s: %w", link.PanelEmail, err)
			}
			slog.InfoContext(ctx, "panel sync removed a link whose client is gone", "email", link.PanelEmail, "id", link.PanelClientID)
			result.Removed++
		}
	}

	for _, client := range panel {
		if linked[client.ID] {
			continue
		}
		link := newLink(client, nil)
		if err := model.Create(ctx, &link); err != nil {
			return result, fmt.Errorf("link client %s: %w", client.Email, err)
		}
		linked[client.ID] = true
		result.Created++
	}

	return result, nil
}

// lockLinks serializes the code that adds links within a transaction: row
// locks can't stop two writers from inserting the same new client at once...
func lockLinks(ctx context.Context) error {
	_, err := db.Exec(ctx, "select pg_advisory_xact_lock(hashtext('client_links'))")

	return err
}

// identified keeps the clients the panel gave a record ID, the only ones a
// link can point at.
func identified(clients []xui.ClientRecord) []xui.ClientRecord {
	var kept []xui.ClientRecord
	for _, client := range clients {
		if client.ID > 0 {
			kept = append(kept, client)
		}
	}

	return kept
}

// hasLinkDrift reports whether the links no longer describe the panel: a
// client without a link, or a link that still carries an old name,
// subscription ID or credential.
func hasLinkDrift(clients []xui.ClientRecord, links map[int64]*models.ClientLink) bool {
	for _, client := range identified(clients) {
		link, ok := links[client.ID]
		if !ok || link.PanelEmail != client.Email || fingerprintChanged(*link, client) {
			return true
		}
	}

	return false
}

func newLink(client xui.ClientRecord, customerID *string) models.ClientLink {
	return models.ClientLink{
		PanelClientID:   client.ID,
		PanelEmail:      client.Email,
		PanelSubID:      client.SubID,
		PanelCredential: credentialHash(client),
		CustomerID:      customerID,
	}
}

// credentialHash is a SHA-256 of the client's UUID, password or auth: enough
// to recognise it, without keeping a working credential in our database.
func credentialHash(client xui.ClientRecord) string {
	credential := cmp.Or(client.UUID, client.Password, client.Auth)
	if credential == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(credential))

	return hex.EncodeToString(sum[:])
}

func fingerprint(client xui.ClientRecord) db.Values {
	return db.Values{"panel_sub_id": client.SubID, "panel_credential": credentialHash(client)}
}

func fingerprintChanged(link models.ClientLink, client xui.ClientRecord) bool {
	return link.PanelSubID != client.SubID || link.PanelCredential != credentialHash(client)
}

// sameClient reports whether the client now holding a link's record ID is the
// one the link was made for. 3x-ui keeps the ID through renames and edits, but
// on SQLite a new client can get the ID of the most recently deleted one; a
// client that matches the link by none of name, subscription ID and
// credential is taken to be such a newcomer.
func sameClient(link models.ClientLink, client xui.ClientRecord) bool {
	if link.PanelEmail == client.Email || (link.PanelSubID == "" && link.PanelCredential == "") {
		return true
	}

	return (link.PanelSubID != "" && link.PanelSubID == client.SubID) ||
		(link.PanelCredential != "" && link.PanelCredential == credentialHash(client))
}

// findLink returns the link of a panel client, by its record ID.
func findLink(ctx context.Context, clientID int64) (*models.ClientLink, error) {
	link, err := model.Query[models.ClientLink]().WhereEq("panel_client_id", clientID).First(ctx)
	if db.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	return &link, nil
}
