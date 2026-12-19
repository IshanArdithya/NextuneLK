// The secret admin path is checked in proxy.ts before anything here renders.
export default function AdminPathLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
