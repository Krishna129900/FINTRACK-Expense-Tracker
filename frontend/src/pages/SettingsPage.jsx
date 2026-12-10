import { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Palette,
  Save,
  Shield,
  User as UserIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import GlassCard from "../components/ui/GlassCard";
import PageTransition from "../components/ui/PageTransition";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { profileApi, setStoredToken } from "../services/api";

export default function SettingsPage() {
  const { user, updateLocalUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const { refreshNotifications } = useNotifications();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [preferredTheme, setPreferredTheme] = useState(
    user?.preferred_theme || theme
  );
  const [preferredCurrency, setPreferredCurrency] = useState(
    user?.preferred_currency || "INR"
  );
  const [profileSaving, setProfileSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState("");

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setEmail(user.email || "");
      setPreferredTheme(user.preferred_theme || theme);
      setPreferredCurrency(user.preferred_currency || "INR");
    }
  }, [user, theme]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      showToast({
        title: "Invalid Name",
        message: "Name must be at least 2 characters.",
        type: "warning",
      });
      return;
    }
    setProfileSaving(true);
    try {
      const res = await profileApi.update({
        name: name.trim(),
        email: email.trim(),
        preferred_theme: preferredTheme,
        preferred_currency: preferredCurrency,
      });
      updateLocalUser(res.user);
      setTheme(res.user.preferred_theme);
      showToast({
        title: "Profile Updated",
        message: "Your preferences and profile details have been saved.",
        type: "success",
      });
    } catch (err) {
      showToast({
        title: "Update Failed",
        message: err.message,
        type: "error",
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdError("");
    if (!currentPassword) {
      setPwdError("Current password is required.");
      return;
    }
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      setPwdError(
        "New password must be 8+ characters with uppercase, lowercase, and a number."
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError("New password and confirmation do not match.");
      return;
    }

    setPwdSaving(true);
    try {
      const res = await profileApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      if (res.token) {
        setStoredToken(res.token);
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      refreshNotifications();
      showToast({
        title: "Password Changed",
        message: "Your password has been updated securely.",
        type: "success",
      });
    } catch (err) {
      setPwdError(err.message || "Could not update password.");
    } finally {
      setPwdSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    showToast({
      title: "Signed Out",
      message: "You have logged out safely.",
      type: "info",
    });
    navigate("/login", { replace: true });
  };

  const initials = (user?.name || "U")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  const inputClass =
    "w-full px-3.5 py-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128]/90 text-sm text-[#101B3C] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4361EE]/40 focus:border-[#4361EE]";

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101B3C] dark:text-white">
          Profile &amp; Settings
        </h1>
        <p className="text-sm text-[#718096] dark:text-slate-400 mt-1">
          Manage your account information, appearance theme, currency preference, and security.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Profile Details */}
        <GlassCard className="lg:col-span-7 p-6">
          <div className="flex items-center gap-3.5 pb-4 border-b border-[#E7EBF3] dark:border-white/10 mb-5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#4361EE] to-[#13B887] text-white font-extrabold flex items-center justify-center shadow-glow-blue shrink-0">
              {initials}
            </div>
            <div>
              <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
                Account Profile
              </h2>
              <p className="text-xs text-[#718096] dark:text-slate-400">
                Update your display details and workspace preferences
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label
                htmlFor="prof-name"
                className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
              >
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#718096] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="prof-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={`${inputClass} pl-10`}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="prof-email"
                className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
              >
                Registered Email
              </label>
              <input
                id="prof-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="prof-theme"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  Preferred Theme
                </label>
                <div className="relative">
                  <Palette className="w-4 h-4 text-[#718096] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="prof-theme"
                    value={preferredTheme}
                    onChange={(e) => setPreferredTheme(e.target.value)}
                    className={`${inputClass} pl-10`}
                  >
                    <option value="light">Light Mode (Soft Fintech)</option>
                    <option value="dark">Dark Mode (Deep Navy)</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="prof-currency"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  Preferred Currency
                </label>
                <select
                  id="prof-currency"
                  value={preferredCurrency}
                  onChange={(e) => setPreferredCurrency(e.target.value)}
                  className={inputClass}
                >
                  <option value="INR">INR (₹) — Indian Rupee (Default)</option>
                  <option value="USD">USD ($) — US Dollar</option>
                  <option value="EUR">EUR (€) — Euro</option>
                  <option value="GBP">GBP (£) — British Pound</option>
                </select>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={profileSaving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue disabled:opacity-60 transition-all"
              >
                {profileSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Save Profile
              </button>
            </div>
          </form>
        </GlassCard>

        {/* Password & Security */}
        <div className="lg:col-span-5 space-y-6">
          <GlassCard className="p-6">
            <div className="flex items-center gap-3 pb-4 border-b border-[#E7EBF3] dark:border-white/10 mb-5">
              <div className="w-11 h-11 rounded-xl bg-[#13B887]/12 text-[#13B887] flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#101B3C] dark:text-white">
                  Change Password
                </h2>
                <p className="text-xs text-[#718096] dark:text-slate-400">
                  Update your password to keep your account secure
                </p>
              </div>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-4">
              {pwdError && (
                <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                  {pwdError}
                </div>
              )}

              <div>
                <label
                  htmlFor="cur-pwd"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  Current Password
                </label>
                <div className="relative">
                  <input
                    id="cur-pwd"
                    type={showCurrent ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718096]"
                  >
                    {showCurrent ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="new-pwd"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="new-pwd"
                    type={showNew ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#718096]"
                  >
                    {showNew ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="conf-pwd"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#718096] dark:text-slate-400 mb-1.5"
                >
                  Confirm New Password
                </label>
                <input
                  id="conf-pwd"
                  type={showNew ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={pwdSaving}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[#101B3C] dark:bg-[#4361EE] hover:opacity-90 text-white transition-all disabled:opacity-60"
              >
                {pwdSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                Update Password
              </button>
            </form>
          </GlassCard>

          <GlassCard className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-[#4361EE] shrink-0 mt-0.5" />
              <div className="text-xs text-[#718096] dark:text-slate-400 leading-relaxed">
                <p className="font-bold text-[#101B3C] dark:text-white mb-1">
                  Data Privacy &amp; Storage Notice
                </p>
                FINTRACK stores your manually recorded transactions and budgets
                in your private account database. It does not connect to or
                collect credentials from external bank accounts.
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Logout from FINTRACK
            </button>
          </GlassCard>
        </div>
      </div>
    </PageTransition>
  );
}
