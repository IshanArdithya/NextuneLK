package commands

import (
	"context"
	"flag"
	"fmt"
	"strings"

	"go.laravel.com/console"

	"app/actions"
	"app/services"
)

// CopyLegacyLinks copies the customers of the old services rows onto the
// client links. The first sync after deploy does this on its own; the
// command previews it (--dry-run) or runs it by hand.
type CopyLegacyLinks struct {
	dryRun bool
	force  bool
}

func (*CopyLegacyLinks) Name() string { return "links:copy" }
func (*CopyLegacyLinks) Description() string {
	return "Copy the customers of the old services rows onto the client links"
}

func (l *CopyLegacyLinks) Flags(flags *flag.FlagSet) {
	flags.BoolVar(&l.dryRun, "dry-run", false, "report what would be copied without writing anything")
	flags.BoolVar(&l.force, "force", false, "run again after the copy ran; links that have a customer keep it")
}

func (l *CopyLegacyLinks) Run(ctx context.Context, c *console.Console) error {
	if !l.dryRun && !l.force {
		copied, err := actions.LegacyLinksCopied(ctx)
		if err != nil {
			return err
		}
		if copied {
			c.Error("The old services links were already copied. Run with --dry-run to preview a new copy, or --force to fill in customers on links that still have none.")

			return console.Exit(1)
		}
	}

	clients, err := services.From(ctx).Panel.Clients(ctx)
	if err != nil {
		return err
	}
	report, err := actions.CopyLegacyLinks(ctx, clients, l.dryRun)
	if err != nil {
		return err
	}

	if l.dryRun {
		c.Line("Dry run: nothing was written.")
	}
	c.Linef("Panel clients matched by credential: %d", report.MatchedByCredential)
	c.Linef("Panel clients matched by name: %d", report.MatchedByName)
	c.Linef("Conflicts (left without a customer): %d", len(report.Conflicts))
	for _, conflict := range report.Conflicts {
		names := make([]string, 0, len(conflict.Customers))
		for _, customer := range conflict.Customers {
			names = append(names, describeCustomer(customer))
		}
		c.Linef("  %s: %s", conflict.Client, strings.Join(names, ", "))
	}
	c.Linef("Clients no longer on the panel: %d", len(report.MissingClients))
	for _, missing := range report.MissingClients {
		c.Linef("  %s: %s", missing.Client, describeCustomer(missing.Customer))
	}
	c.Linef("Payments tied to their customer's only client: %d", report.PaymentsLinked)
	c.Linef("Payments left on customers with several clients: %d", report.PaymentsLeftOnCustomer)

	return nil
}

func describeCustomer(customer actions.LegacyCustomer) string {
	if customer.Name == nil {
		return customer.ID
	}

	return fmt.Sprintf("%s (%s)", *customer.Name, customer.ID)
}
