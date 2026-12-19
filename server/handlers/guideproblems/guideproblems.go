// Package guideproblems edits the troubleshooting shown on every setup guide.
package guideproblems

import (
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/models"
	"app/reply"
)

type ProblemsForm struct {
	Problems []models.GuideProblem `json:"problems"`
}

func (f *ProblemsForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Problems, rule.Present, rule.Max(30)),
	)
}

func Update(r *web.Request) *web.Response {
	form, err := r.Validate[ProblemsForm]()
	if err != nil {
		return reply.Error(r, err)
	}

	problems := form.Problems
	if problems == nil {
		problems = []models.GuideProblem{}
	}
	if err := actions.SaveGuideProblems(r, problems); err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Problems saved.", problems)
}
