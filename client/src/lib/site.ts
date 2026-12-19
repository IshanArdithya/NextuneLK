// While false, the public site is only the usage page: the home page (with
// plans), the setup guides and any other public route redirect to /usage,
// and their links stay visible but grayed out. Set NEXT_PUBLIC_PUBLIC_PAGES=true
// (in .env.local, or at build time) to bring them back. It is read at build
// time, like every NEXT_PUBLIC_ variable.
export const PUBLIC_PAGES_ENABLED = process.env.NEXT_PUBLIC_PUBLIC_PAGES === "true";

export const homeHref = PUBLIC_PAGES_ENABLED ? "/" : "/usage";

// No phone number or email on the public site for now: customers come through
// friends, so help goes through the person who set their account up.
export const helpLine = "Message the person who set up your account.";

export const plans = [
  { name: "Basic", price: 250, dataGb: 100, connections: 1 },
  { name: "Pro", price: 500, dataGb: 300, connections: 2 },
] as const;

export const navLinks = [
  { label: "Plans", href: "/#plans", enabled: PUBLIC_PAGES_ENABLED },
  { label: "Setup", href: "/setup", enabled: PUBLIC_PAGES_ENABLED },
];
