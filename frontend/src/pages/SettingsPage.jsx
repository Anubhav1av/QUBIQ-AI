import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Save, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { getApiErrorMessage, userAPI } from "../services/api";
import { ConfirmDialog } from "../components/ConfirmDialog";

export function SettingsPage() {
  const { user, refreshProfile, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [ttsEnabled, setTtsEnabled] = useState(user?.settings?.ttsEnabled ?? true);
  const [ttsRate, setTtsRate] = useState(user?.settings?.ttsRate ?? 1.0);
  const [retainTranscripts, setRetainTranscripts] = useState(
    user?.settings?.retainTranscripts ?? true
  );
  const [preferredMicId, setPreferredMicId] = useState(user?.settings?.preferredMicId || "");
  const [preferredCameraId, setPreferredCameraId] = useState(
    user?.settings?.preferredCameraId || ""
  );
  const [mics, setMics] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        setMics(devices.filter((d) => d.kind === "audioinput"));
        setCameras(devices.filter((d) => d.kind === "videoinput"));
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await userAPI.updateSettings({
        theme,
        ttsEnabled,
        ttsRate: Number(ttsRate),
        retainTranscripts,
        preferredMicId,
        preferredCameraId,
      });
      await refreshProfile();
      showToast("Settings saved.", "success");
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to update settings."), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    setConfirmDeleteOpen(false);
    try {
      await userAPI.deleteAccount();
      await logout();
      showToast("Account deleted permanently.", "success");
      navigate("/");
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to delete account."), "error");
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="pb-4 border-b border-border">
        <span className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1">
          <span className="w-6 h-px bg-foreground/30" /> Preferences
        </span>
        <h1 className="text-3xl sm:text-4xl font-display tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Customize theme, speech playback, and data retention preferences
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-card border border-border p-6 space-y-5">
        <div>
          <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-2">
            Application Theme
          </label>
          <div className="flex gap-3">
            {["dark", "light"].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTheme(mode)}
                className={`px-5 py-2.5 border text-xs font-mono uppercase tracking-wider transition ${
                  theme === mode
                    ? "border-foreground bg-foreground text-background font-semibold"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {mode} Mode
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between p-4 bg-background border border-border cursor-pointer">
          <div>
            <span className="text-sm font-medium block">Text-to-Speech Question Playback</span>
            <span className="text-xs text-muted-foreground">
              Automatically read new interview questions aloud
            </span>
          </div>
          <input
            type="checkbox"
            checked={ttsEnabled}
            onChange={(e) => setTtsEnabled(e.target.checked)}
            className="w-4 h-4 accent-[#eca8d6]"
          />
        </label>

        <div>
          <div className="flex justify-between text-xs font-mono mb-1.5">
            <span className="uppercase text-muted-foreground">Speech Playback Speed</span>
            <span className="text-[var(--accent-pink-text)]">{ttsRate}x</span>
          </div>
          <input
            type="range"
            min={0.7}
            max={1.5}
            step={0.1}
            value={ttsRate}
            onChange={(e) => setTtsRate(Number(e.target.value))}
            className="w-full accent-[#eca8d6]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="preferred-camera-select"
              className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5"
            >
              Default Camera Preference
            </label>
            <select
              id="preferred-camera-select"
              value={preferredCameraId}
              onChange={(e) => setPreferredCameraId(e.target.value)}
              className="w-full px-3 py-2.5 bg-background border border-border text-xs font-mono text-foreground rounded"
            >
              <option value="">System Default Camera</option>
              {cameras.map((c, idx) => (
                <option key={c.deviceId || idx} value={c.deviceId}>
                  {c.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="preferred-mic-select"
              className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5"
            >
              Default Microphone Preference
            </label>
            <select
              id="preferred-mic-select"
              value={preferredMicId}
              onChange={(e) => setPreferredMicId(e.target.value)}
              className="w-full px-3 py-2.5 bg-background border border-border text-xs font-mono text-foreground rounded"
            >
              <option value="">System Default Microphone</option>
              {mics.map((m, idx) => (
                <option key={m.deviceId || idx} value={m.deviceId}>
                  {m.label || `Microphone ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-center justify-between p-4 bg-background border border-border cursor-pointer">
          <div>
            <span className="text-sm font-medium block">Retain Original Voice Transcripts</span>
            <span className="text-xs text-muted-foreground">
              Store unedited speech transcripts alongside your edited final answer for communication
              analysis
            </span>
          </div>
          <input
            type="checkbox"
            checked={retainTranscripts}
            onChange={(e) => setRetainTranscripts(e.target.checked)}
            className="w-4 h-4 accent-[#eca8d6]"
          />
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-foreground hover:bg-foreground/90 text-background text-sm font-semibold transition"
          >
            <Save className="w-4 h-4" /> {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>

      {/* Danger Zone */}
      <div className="bg-rose-500/5 border border-rose-500/30 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-rose-500 dark:text-rose-300">Delete Account</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Permanently remove your profile, resumes, interview history, and reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmDeleteOpen(true)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition"
        >
          <Trash2 className="w-4 h-4" /> Delete Account
        </button>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Permanently Delete Account?"
        message="This action cannot be undone. All your interviews, reports, resumes, and profile information will be deleted forever."
        confirmLabel="Delete Permanently"
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
