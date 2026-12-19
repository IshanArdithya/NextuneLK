"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { adminUrl, useSession } from "@/lib/auth";
import api, { apiError } from "@/lib/api";
import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

export default function AdminSetupPage() {
    const [newEmail, setNewEmail] = useState("");
    const [newPassword, setNewPassword] = useState("");

    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState(false);
    const router = useRouter();

    const { user, isPending } = useSession();

    useEffect(() => {
        if (isPending || success) return;
        if (!user) router.replace(adminUrl("/login"));
        else if (!user.needsPasswordChange) router.replace(adminUrl());
    }, [user, isPending, success, router]);

    const handleUpdate = async (e: React.FormEvent) => {
        e.preventDefault();

        if (newPassword !== confirmPassword) {
            setError("The two passwords don't match.");
            return;
        }

        if (newPassword.length < 10 || !/[a-z]/i.test(newPassword) || !/\d/.test(newPassword)) {
            setError("Use at least 10 characters, with letters and numbers.");
            return;
        }

        setLoading(true);
        setError("");

        try {
            await api.post("/admin/auth/finalize-setup", { newEmail, newPassword });

            setSuccess(true);
            setTimeout(() => router.replace(adminUrl()), 1500);
        } catch (err) {
            setError(apiError(err, "Failed to finalize setup."));
        } finally {
            setLoading(false);
        }
    };


    if (isPending) return null;

    return (
        <div className="admin-root flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10 text-foreground">
            <div className="w-full max-w-[440px]">
                <div className="mb-6 flex flex-col items-center gap-3 text-center">
                    <span aria-hidden className="grid size-9 place-items-center rounded-lg bg-primary text-[15px] font-bold text-primary-foreground">
                        N
                    </span>
                    <div>
                        <h1 className="text-lg font-semibold tracking-tight">NextuneLK admin</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">One more step before you start.</p>
                    </div>
                </div>

                <div className="rounded-xl border bg-card text-card-foreground shadow-[0_1px_2px_hsl(195_37%_10%/0.04)] dark:shadow-none">
                    {success ? (
                        <div role="status" className="flex flex-col items-center px-6 py-12 text-center">
                            <CheckCircle2 className="mb-3 size-8 text-good" aria-hidden />
                            <h2 className="text-base font-semibold">Your sign-in is saved</h2>
                            <p className="mt-1 text-sm text-muted-foreground">Taking you to the dashboard.</p>
                        </div>
                    ) : (
                        <form onSubmit={handleUpdate}>
                            <div className="border-b px-5 pb-4 pt-5 sm:px-6">
                                <h2 className="text-base font-semibold">Set your own sign-in</h2>
                                <p className="mt-1 text-[13px] text-muted-foreground">
                                    Replace the temporary email and password with your own. Use these from now on.
                                </p>
                            </div>

                            <div className="grid gap-4 px-5 py-5 sm:px-6">
                                {error && (
                                    <div role="alert" className="flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2.5 text-[13px] text-bad">
                                        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                                        <span>{error}</span>
                                    </div>
                                )}

                                <div className="grid gap-1.5">
                                    <Label htmlFor="new-email" className="text-[13px]">Email</Label>
                                    <Input
                                        id="new-email"
                                        type="email"
                                        autoComplete="username"
                                        placeholder="you@example.com"
                                        className="h-10"
                                        value={newEmail}
                                        onChange={(e) => setNewEmail(e.target.value)}
                                        required
                                    />
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="grid content-start gap-1.5">
                                        <Label htmlFor="new-password" className="text-[13px]">New password</Label>
                                        <Input
                                            id="new-password"
                                            type="password"
                                            autoComplete="new-password"
                                            aria-describedby="new-password-hint"
                                            className="h-10"
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            required
                                        />
                                    </div>
                                    <div className="grid content-start gap-1.5">
                                        <Label htmlFor="confirm-password" className="text-[13px]">Repeat password</Label>
                                        <Input
                                            id="confirm-password"
                                            type="password"
                                            autoComplete="new-password"
                                            className="h-10"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            required
                                        />
                                    </div>
                                </div>
                                <p id="new-password-hint" className="-mt-2 text-xs text-muted-foreground">
                                    At least 10 characters, with letters and numbers.
                                </p>
                            </div>

                            <div className="border-t px-5 py-4 sm:px-6">
                                <Button type="submit" className="h-10 w-full" disabled={loading}>
                                    {loading && <Loader2 className="animate-spin" />}
                                    {loading ? "Saving" : "Save and continue"}
                                </Button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}
