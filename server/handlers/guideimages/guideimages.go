// Package guideimages takes screenshots and logos for the setup guides and
// serves them back.
package guideimages

import (
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/actions"
	"app/models"
	"app/reply"
)

type ImageForm struct {
	File *web.Upload `json:"file"`
}

func (f *ImageForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.File,
			rule.Required,
			rule.Mimes(actions.GuideImageTypes()...).Message("Upload a PNG, JPEG, WebP or GIF image."),
			rule.Max(2048).Message("The image may be at most 2 MB."),
		),
	)
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[ImageForm]()
	if err != nil {
		return reply.Error(r, err)
	}

	url, err := actions.StoreGuideImage(r, form.File)
	if err != nil {
		return reply.Error(r, err)
	}

	return reply.Message("Image uploaded.", map[string]string{"url": url})
}

// Show serves an uploaded image. Its name is the hash of its bytes, so it
// never changes and browsers may keep it for good.
func Show(r *web.Request) *web.Response {
	image, err := model.Find[models.GuideImage](r, r.PathValue("name"))
	if err != nil {
		return reply.Error(r, err)
	}

	res := web.Text("")
	res.Body = image.Data

	return res.
		WithHeader("Content-Type", image.ContentType).
		WithHeader("Cache-Control", "public, max-age=31536000, immutable").
		WithHeader("X-Content-Type-Options", "nosniff")
}
