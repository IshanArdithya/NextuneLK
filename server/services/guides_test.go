package services

import (
	"context"
	"testing"
)

func TestAGuidePageBuiltDuringAChangeIsNotKept(t *testing.T) {
	var cache GuideCache
	builds := 0
	build := func(context.Context) (GuidePage, error) {
		builds++
		if builds == 1 {
			cache.Forget()
		}

		return GuidePage{ETag: `"v1"`}, nil
	}

	for range 3 {
		if _, err := cache.Remember(t.Context(), build); err != nil {
			t.Fatal(err)
		}
	}

	if builds != 2 {
		t.Errorf("built %d times, want 2: the page built while a change landed must be rebuilt once, then kept", builds)
	}
}
