import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Moon, Sun } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useTheme } from "../context/ThemeContext";
import { authAPI, getApiErrorMessage } from "../services/api";
import { AsciiScene } from "../components/landing/AsciiScene";
import { BrandLogo } from "../components/BrandLogo";

function AuthShell({ title, subtitle, children }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background text-foreground px-4 py-12 overflow-hidden">
      {/* Subtle Template Grid & ASCII Studio Backdrop */}
      <div className="absolute inset-0 pointer-events-none opacity-25">
        <AsciiScene className="opacity-45" />
      </div>
      <div className="absolute inset-0 pointer-events-none opacity-15">
        {[...Array(6)].map((_, i) => (
          <div
            key={`ah-${i}`}
            className="absolute h-px bg-foreground/20 left-0 right-0"
            style={{ top: `${16.6 * (i + 1)}%` }}
          />
        ))}
        {[...Array(8)].map((_, i) => (
          <div
            key={`av-${i}`}
            className="absolute w-px bg-foreground/20 top-0 bottom-0"
            style={{ left: `${12.5 * (i + 1)}%` }}
          />
        ))}
      </div>

      <div className="relative z-10 max-w-md w-full">
        <div className="flex items-center justify-between mb-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-foreground transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-full border border-border bg-card hover:bg-accent transition"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 text-[#fbbf24]" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
        </div>

        <div className="border border-border bg-card/95 backdrop-blur-xl p-7 sm:p-9 shadow-2xl">
          <div className="flex items-center pb-5 mb-6 border-b border-border">
            <Link
              to="/"
              className="inline-flex items-center cursor-pointer transition-opacity duration-200 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 rounded-sm"
            >
              <BrandLogo />
            </Link>
          </div>

          <h1 className="text-3xl sm:text-4xl font-display tracking-tight text-foreground">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

const INPUT_CLASS =
  "w-full px-3.5 py-2.5 bg-background border border-border focus:outline-none focus:border-foreground text-sm text-foreground placeholder:text-muted-foreground transition-colors rounded";

export function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login({ email, password });
      showToast("Logged in successfully.", "success");
      navigate("/dashboard");
    } catch (err) {
      setError(getApiErrorMessage(err, "Login failed."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to continue your interview practice">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 text-xs font-mono">
            {error}
          </div>
        )}

        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@university.edu"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-mono text-[var(--accent-pink-text)] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`${INPUT_CLASS} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition"
              aria-label="Toggle password visibility"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-full bg-foreground hover:bg-foreground/90 disabled:opacity-60 text-background font-semibold text-sm transition inline-flex items-center justify-center gap-2 group"
        >
          <span>{submitting ? "Signing in..." : "Sign In"}</span>
          {!submitting && (
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          )}
        </button>

        <p className="text-center text-sm text-muted-foreground pt-2">
          Don&apos;t have an account?{" "}
          <Link to="/register" className="text-foreground font-semibold underline underline-offset-4">
            Create one
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await register({ fullName, email, password, confirmPassword });
      showToast("Account created successfully!", "success");
      navigate("/dashboard");
    } catch (err) {
      setError(getApiErrorMessage(err, "Registration failed."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Create your account" subtitle="Start practicing AI-powered mock interviews">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 text-xs font-mono">
            {error}
          </div>
        )}

        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
            Full Name
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Alex Johnson"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="alex@example.com"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
            Password (min 8 chars)
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`${INPUT_CLASS} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition"
              aria-label="Toggle password visibility"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
            Confirm Password
          </label>
          <input
            type={showPassword ? "text" : "password"}
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="••••••••"
            className={INPUT_CLASS}
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-full bg-foreground hover:bg-foreground/90 disabled:opacity-60 text-background font-semibold text-sm transition inline-flex items-center justify-center gap-2 group"
        >
          <span>{submitting ? "Creating Account..." : "Sign Up"}</span>
          {!submitting && (
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          )}
        </button>

        <p className="text-center text-sm text-muted-foreground pt-2">
          Already registered?{" "}
          <Link to="/login" className="text-foreground font-semibold underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setStatus("");
    setLoading(true);
    try {
      const res = await authAPI.forgotPassword(email);
      setStatus(res.data.message);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to send password reset email."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your account email to receive a reset link"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 text-xs font-mono">
            {error}
          </div>
        )}
        {status && (
          <div className="p-3 border border-emerald-500/40 bg-emerald-500/10 text-emerald-500 dark:text-emerald-300 text-xs font-mono">
            {status}
          </div>
        )}

        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={INPUT_CLASS}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 rounded-full bg-foreground hover:bg-foreground/90 disabled:opacity-60 text-background font-semibold text-sm transition"
        >
          {loading ? "Sending..." : "Send Reset Link"}
        </button>

        <p className="text-center text-sm text-muted-foreground pt-2">
          <Link to="/login" className="text-foreground underline underline-offset-4">
            Return to Login
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      await authAPI.resetPassword({ token, password, confirmPassword });
      showToast("Password reset successfully! Please log in.", "success");
      navigate("/login");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to reset password."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Enter a strong new password for your account"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 text-xs font-mono">
            {error}
          </div>
        )}
        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
            New Password
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
            Confirm New Password
          </label>
          <input
            type="password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 rounded-full bg-foreground hover:bg-foreground/90 disabled:opacity-60 text-background font-semibold text-sm transition"
        >
          {loading ? "Updating..." : "Reset Password"}
        </button>
      </form>
    </AuthShell>
  );
}
