import React, { useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { ArrowRight, FileCheck2, Lock, Mail, MessageSquareText, ShieldCheck, UploadCloud, User as UserIcon } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { FileSaathiLogoHorizontal } from "@/components/brand/FileSaathiBrandMarks";
import { Button, Card, Input } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/Tabs";
import { Text3DFlip } from "@/components/ui/Text3DFlip";
import { BlurFade } from "@/components/ui/blur-fade";
import { CapabilitiesBentoSection } from "@/components/landing/CapabilitiesBentoSection";
import { Footer } from "@/components/layout/Footer";
import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { useTheme } from "@/components/theme/ThemeProvider";
import { ThemeAwareBackground } from "@/components/layout/ThemeAwareBackground";

const AUTH_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const VALUE_POINTS = [
  {
    icon: UploadCloud,
    title: "Upload your files",
    description: "PDFs, Word docs, spreadsheets, slides, notes, and scanned images.",
  },
  {
    icon: MessageSquareText,
    title: "Ask in plain English",
    description: "Get clear answers, summaries, comparisons, and study notes fast.",
  },
  {
    icon: FileCheck2,
    title: "Verify every answer",
    description: "Click inline citations to jump straight to the exact source page.",
  },
];

export const AuthPage: React.FC = () => {
  const setUser = useAppStore((s) => s.setUser);
  const showToast = useAppStore((s) => s.showToast);
  const { theme, setTheme } = useTheme();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const focusSignIn = () => {
    emailInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => emailInputRef.current?.focus(), 250);
  };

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
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-canvas pt-10 text-text-primary lg:pt-16">
        <div className="fixed right-4 top-4 z-30 lg:right-6 lg:top-6">
          <AnimatedThemeToggler
            theme={theme}
            onThemeChange={setTheme}
            duration={400}
            variant="circle"
            className="shadow-card"
          />
        </div>

        <ThemeAwareBackground variant="fixed" />

        <div className="fs-container relative z-10 flex-1">
          <div className="fs-grid items-center">
            {/* Left: Concise product identity & purpose */}
            <BlurFade delay={0.04} duration={0.42} offset={10} direction="up" blur="6px" className="col-span-full flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
              <FileSaathiLogoHorizontal variant={theme} height={46} animated />
              <p className="fs-eyebrow mt-4 text-brand-bright">
                Ask. Explore. Understand.
              </p>

              <h1 className="fs-display mt-4 max-w-lg text-text-primary">
                <Text3DFlip className="justify-center lg:justify-start">
                  Your documents, answered with source proof.
                </Text3DFlip>
              </h1>
              <p className="fs-prose mt-4 max-w-md text-text-muted">
                A private AI workspace to upload files, ask questions, and inspect exact citations before you trust an answer.
              </p>

              <ul className="mt-6 hidden w-full max-w-md space-y-4 lg:block">
                {VALUE_POINTS.map((point) => {
                  const Icon = point.icon;
                  return (
                    <li key={point.title} className="flex items-start gap-4">
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-brand/30 bg-brand/10 text-brand-bright"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="fs-body font-medium text-text-primary">{point.title}</div>
                        <p className="fs-caption mt-1 text-text-muted">{point.description}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </BlurFade>

            {/* Right: Primary authentication card */}
            <BlurFade delay={0.12} duration={0.44} offset={12} direction="up" blur="6px" className="col-span-full mx-auto w-full max-w-md lg:col-span-5 lg:col-start-8 lg:mx-0 lg:max-w-none">
              <Card className="space-y-6 border-strong/70 bg-surface p-6 shadow-elevated">
              <div className="relative min-h-[54px] overflow-hidden">
                <AnimatePresence initial={false}>
                  <motion.div
                    key={mode}
                    initial={{ opacity: 0, y: mode === "register" ? 10 : -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: mode === "register" ? -10 : 10, position: "absolute", top: 0, left: 0, right: 0 }}
                    transition={{ duration: 0.28, ease: AUTH_EASE }}
                    className="space-y-1"
                  >
                    <h2 className="fs-h2 text-text-primary">
                      {mode === "login" ? "Sign in to your workspace" : "Create your workspace"}
                    </h2>
                    <p className="fs-caption text-text-muted">
                      {mode === "login"
                        ? "Pick up where you left off with your uploaded documents."
                        : "Start organizing and querying your files privately."}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>

              <Tabs
                ariaLabel="Authentication mode"
                fullWidth
                value={mode}
                onChange={(next) => {
                  setMode(next);
                  setErrorMsg("");
                }}
                options={[
                  { value: "login", label: "Sign In" },
                  { value: "register", label: "Create Account" },
                ]}
              />

              <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col">
                <AnimatePresence initial={false}>
                  {mode === "register" && (
                    <motion.div
                      key="full-name-field"
                      initial={{ height: 0, opacity: 0, y: -6 }}
                      animate={{ height: "auto", opacity: 1, y: 0 }}
                      exit={{ height: 0, opacity: 0, y: -6 }}
                      transition={{ duration: 0.32, ease: AUTH_EASE }}
                      className="overflow-hidden"
                    >
                      <div className="pb-4">
                        <label htmlFor="auth-display-name" className="fs-label mb-1.5 block text-text-secondary">
                          Full Name
                        </label>
                        <div className="relative">
                          <UserIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" aria-hidden="true" />
                          <Input
                            id="auth-display-name"
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Alex Morgan"
                            autoComplete="name"
                            className="h-10 pl-9"
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="mb-4">
                  <label htmlFor="auth-email" className="fs-label mb-1.5 block text-text-secondary">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" aria-hidden="true" />
                    <Input
                      ref={emailInputRef}
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      autoComplete="email"
                      className="h-10 pl-9"
                    />
                  </div>
                </div>

                <div className="mb-4">
                  <label htmlFor="auth-password" className="fs-label mb-1.5 block text-text-secondary">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" aria-hidden="true" />
                    <Input
                      id="auth-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === "register" ? "Min 8 chars, upper, lower & number" : "Enter your password"}
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      className="h-10 pl-9"
                    />
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {errorMsg && (
                    <motion.div
                      key="auth-error"
                      role="alert"
                      initial={{ height: 0, opacity: 0, y: -4 }}
                      animate={{ height: "auto", opacity: 1, y: 0 }}
                      exit={{ height: 0, opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: AUTH_EASE }}
                      className="overflow-hidden"
                    >
                      <div className="mb-4 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger-text">
                        {errorMsg}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div
                  className="fs-auth-cta-shell w-full"
                  data-mode={mode}
                  data-disabled={submitting ? "true" : "false"}
                >
                  <Button
                    type="submit"
                    loading={submitting}
                    size="lg"
                    className={`relative z-10 w-full overflow-hidden ${
                      mode === "register"
                        ? "rounded-[calc(var(--fs-radius-md)-1.5px)] border-transparent hover:border-transparent"
                        : "active:scale-[0.97]"
                    }`}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={submitting ? "loading" : mode}
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -5 }}
                        transition={{ duration: 0.18, ease: AUTH_EASE }}
                        className="inline-flex items-center justify-center gap-2"
                      >
                        {submitting ? (
                          "Please wait..."
                        ) : mode === "login" ? (
                          <>
                            <span>Sign In to Workspace</span>
                            <ArrowRight className="fs-auth-arrow h-4 w-4 shrink-0" aria-hidden="true" />
                          </>
                        ) : (
                          "Create Account"
                        )}
                      </motion.span>
                    </AnimatePresence>
                  </Button>
                </div>
              </form>

              <div className="fs-caption flex items-center justify-center gap-2 border-t border-subtle pt-4 text-text-muted">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                <span>Private per-user document isolation with encrypted HttpOnly sessions.</span>
              </div>
              </Card>
            </BlurFade>
          </div>

          <CapabilitiesBentoSection onTryClick={focusSignIn} />
        </div>

        <Footer className="relative z-10 mt-8" />
      </div>
    </MotionConfig>
  );
};
