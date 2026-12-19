package services

import (
	"context"
	"net/http"
	"sync"

	"go.laravel.com/web"
)

// GuidePage is the public guides response, encoded once and served as is.
type GuidePage struct {
	Body []byte
	ETag string
}

// GuideCache keeps the public guides response in memory until an admin
// changes them.
type GuideCache struct {
	mu         sync.Mutex
	page       *GuidePage
	generation uint64
}

// Remember returns the cached page, building it when there is none. A page
// built while an admin's change landed is served but not kept, so the next
// read sees the change...
func (c *GuideCache) Remember(ctx context.Context, build func(context.Context) (GuidePage, error)) (GuidePage, error) {
	c.mu.Lock()
	page, generation := c.page, c.generation
	c.mu.Unlock()
	if page != nil {
		return *page, nil
	}

	built, err := build(ctx)
	if err != nil {
		return GuidePage{}, err
	}

	c.mu.Lock()
	if c.generation == generation {
		c.page = &built
	}
	c.mu.Unlock()

	return built, nil
}

func (c *GuideCache) Forget() {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.page = nil
	c.generation++
}

// ForgetGuides drops the cached public guides after every write to the routes
// it guards. It runs once the handler has returned, after its transaction
// committed, so a rebuild can't pick up the old rows.
type ForgetGuides struct{}

func (ForgetGuides) Handle(r *web.Request, next web.Next) *web.Response {
	res := next(r)
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		From(r).Guides.Forget()
	}

	return res
}
