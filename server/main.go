package main

import (
	laravel "go.laravel.com"

	"app/bootstrap"
)

func main() {
	bootstrap.AdoptLegacyEnv()
	laravel.Run(bootstrap.Options())
}
