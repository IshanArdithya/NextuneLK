"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { adminUrl, currentUser, signIn } from "@/lib/auth";
import { apiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";

export default function LoginPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const router = useRouter();

    useEffect(() => {
        void currentUser().then((user) => {
            if (user) router.replace(adminUrl(user.needsPasswordChange ? "/setup" : ""));
        });
    }, [router]);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError("");

        try {
            const user = await signIn(email, password);
            router.replace(adminUrl(user.needsPasswordChange ? "/setup" : ""));
        } catch (err) {
            setError(apiError(err, "That email and password don't match. Try again."));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="admin-root flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10 text-foreground">
            <div className="w-full max-w-[380px]">
                <div className="mb-6 flex flex-col items-center gap-3 text-center">
                    <span aria-hidden className="grid size-9 place-items-center rounded-lg bg-primary text-[15px] font-bold text-primary-foreground">
                        N
                    </span>
                    <div>
                        <h1 className="text-lg font-semibold tracking-tight">NextuneLK admin</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">Sign in to manage clients and payments.</p>
                    </div>
                </div>

                <div className="rounded-xl border bg-card p-5 text-card-foreground shadow-[0_1px_2px_hsl(195_37%_10%/0.04)] sm:p-6 dark:shadow-none">
                    <form onSubmit={handleLogin} className="grid gap-4">
                        {error && (
                            <div role="alert" className="flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2.5 text-[13px] text-bad">
                                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                                <span>{error}</span>
                            </div>
                        )}

                        <div className="grid gap-1.5">
                            <Label htmlFor="email" className="text-[13px]">Email</Label>
                            <Input
                                id="email"
                                type="email"
                                autoComplete="username"
                                autoFocus
                                placeholder="you@example.com"
                                className="h-10"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                        </div>

                        <div className="grid gap-1.5">
                            <Label htmlFor="password" className="text-[13px]">Password</Label>
                            <div className="relative">
                                <Input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    autoComplete="current-password"
                                    className="h-10 pr-10"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((v) => !v)}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                    aria-pressed={showPassword}
                                    className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                                >
                                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                                </button>
                            </div>
                        </div>

                        <Button type="submit" className="mt-1 h-10 w-full" disabled={loading}>
                            {loading && <Loader2 className="animate-spin" />}
                            {loading ? "Signing in" : "Sign in"}
                        </Button>
                    </form>
                </div>
            </div>
        </div>
    );
}
