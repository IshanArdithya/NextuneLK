package models

import (
	"encoding/json/jsontext"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	"app/rules"
)

// GuideDevice is a kind of device the setup guides cover, such as Android,
// shown at /setup/<slug>.
type GuideDevice struct {
	ID        string    `json:"id" db:",uuid"`
	Slug      string    `json:"slug"`
	Name      string    `json:"name"`
	Short     string    `json:"short"`
	Published bool      `json:"published"`
	Position  int64     `json:"position"`
	CreatedAt time.Time `json:"-"`
	UpdatedAt time.Time `json:"-"`

	Apps []GuideApp `json:"apps" model:"has_many,foreign_key=device_id"`
}

// GuideApp is a VPN app for one device, with how to install it and connect.
type GuideApp struct {
	ID           string                   `json:"id" db:",uuid"`
	DeviceID     string                   `json:"deviceId"`
	Slug         string                   `json:"slug"`
	Name         string                   `json:"name"`
	Summary      string                   `json:"summary"`
	Recommended  bool                     `json:"recommended"`
	Published    bool                     `json:"published"`
	Position     int64                    `json:"position"`
	Logo         *string                  `json:"logo"`
	Note         *string                  `json:"note"`
	Downloads    db.JSON[[]GuideDownload] `json:"downloads"`
	InstallSteps db.JSON[[]GuideStep]     `json:"installSteps"`
	ConnectSteps db.JSON[[]GuideStep]     `json:"connectSteps"`
	Problems     db.JSON[[]GuideProblem]  `json:"problems"`
	CreatedAt    time.Time                `json:"-"`
	UpdatedAt    time.Time                `json:"updatedAt"`
}

// GuideImage is a screenshot or logo uploaded for the guides, named by the
// hash of its bytes so the same picture is stored once.
type GuideImage struct {
	ID          string    `json:"id"`
	ContentType string    `json:"contentType"`
	Size        int64     `json:"size"`
	Data        []byte    `json:"-"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

// Setting is a site-wide value kept as JSON under a fixed key.
type Setting struct {
	ID        string                  `json:"id"`
	Value     db.JSON[jsontext.Value] `json:"value"`
	CreatedAt time.Time               `json:"createdAt"`
	UpdatedAt time.Time               `json:"updatedAt"`
}

// SettingGuideProblems holds the troubleshooting shown on every guide.
const SettingGuideProblems = "guides.problems"

type GuideDownload struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

func (d *GuideDownload) Rules() validation.Rules {
	return validation.For(d,
		rule.Field(&d.Label, rule.Required, rule.Max(60)),
		rule.Field(&d.URL, rule.Required, rule.Max(500), rule.URL),
	)
}

type GuideStep struct {
	Title   string  `json:"title"`
	Body    string  `json:"body"`
	Command *string `json:"command"`
	Image   *string `json:"image"`
}

func (s *GuideStep) Rules() validation.Rules {
	return validation.For(s,
		rule.Field(&s.Title, rule.Required, rule.Max(120)),
		rule.Field(&s.Body, rule.Required, rule.Max(2000)),
		rule.Field(&s.Command, rule.Max(500)),
		rule.Field(&s.Image, rule.Max(500), rules.SiteURL{}),
	)
}

type GuideProblem struct {
	Problem  string `json:"problem"`
	Solution string `json:"solution"`
}

func (p *GuideProblem) Rules() validation.Rules {
	return validation.For(p,
		rule.Field(&p.Problem, rule.Required, rule.Max(160)),
		rule.Field(&p.Solution, rule.Required, rule.Max(2000)),
	)
}
