import React, { useState } from "react";
import { Lock, Mail, ShieldCheck, User as UserIcon } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { FileSaathiLogoHorizontal } from "@/components/brand/FileSaathiBrandMarks";
import { Button, Card, Input } from "@/components/ui/primitives";

export const AuthPage: React.FC = () => {
  const setUser = useAppStore((s) => s.setUser);
  const showToast = useAppStore((s) => s.showToast);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!email.trim()) {
      setErrorMsg("Please enter your email address.");
      return;
    }
    if (mode === "register") {
      if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
        setErrorMsg("Password must be at least 8 characters and include uppercase, lowercase, and a number.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res =
        mode === "login"
          ? await api.auth.login({ email: email.trim(), password })
          : await api.auth.register({
              email: email.trim(),
              display_name: displayName.trim() || email.split("@")[0],
              password,
            });
      setUser(res.user);
      showToast(
        mode === "login" ? `Welcome back, ${res.user.display_name}.` : "Workspace account created.",
        "success"
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0B0D12] px-4 py-10 text-[#F8FAFC]">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <FileSaathiLogoHorizontal variant="dark" height={34} />
          <p className="text-xs font-medium tracking-wide text-[#A5B4FC]">
            Ask. Explore. Understand.
          </p>
        </div>

        <Card className="border-slate-800/90 p-6 space-y-5 shadow-2xl">
          <div className="flex rounded-lg border border-slate-800 bg-[#0B0D12] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setErrorMsg("");
              }}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === "login" ? "bg-[#6366F1] text-white" : "text-[#94A3B8] hover:text-[#F8FAFC]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setErrorMsg("");
              }}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === "register" ? "bg-[#6366F1] text-white" : "text-[#94A3B8] hover:text-[#F8FAFC]"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {mode === "register" && (
              <div>
                <label htmlFor="auth-display-name" className="mb-1.5 block text-xs font-medium text-[#F8FAFC]">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                  <Input
                    id="auth-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Morgan"
                    autoComplete="name"
                    className="pl-9"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-[#F8FAFC]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                <Input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  autoComplete="email"
                  className="pl-9"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium text-[#F8FAFC]">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                <Input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Min 8 chars, upper, lower & number" : "Enter your password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  className="pl-9"
                />
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {errorMsg}
              </div>
            )}

            <Button type="submit" disabled={submitting} className="w-full h-10">
              {submitting ? "Please wait..." : mode === "login" ? "Sign In to Workspace" : "Create Account"}
            </Button>
          </form>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#94A3B8]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" />
            <span>Private per-user document isolation with encrypted HttpOnly sessions.</span>
          </div>
        </Card>
      </div>
    </div>
  );
};
