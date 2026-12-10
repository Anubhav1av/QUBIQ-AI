import { useEffect, useState } from "react";
import { FileText, Loader2, Save, Trash2, Upload } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getApiErrorMessage, resumeAPI, userAPI } from "../services/api";
import { PROGRAMMING_LANGUAGES, TECHNICAL_FIELDS } from "../utils/fields";

const INPUT_CLASS =
  "w-full px-3.5 py-2.5 bg-background border border-border text-sm text-foreground focus:outline-none focus:border-foreground transition-colors rounded";

export function ProfilePage() {
  const { user, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName || "");
  const [education, setEducation] = useState(user?.education || "");
  const [profilePicture, setProfilePicture] = useState(user?.profilePicture || "");
  const [skillsText, setSkillsText] = useState((user?.skills || []).join(", "));
  const [preferredField, setPreferredField] = useState(
    user?.preferredField || TECHNICAL_FIELDS[0].id
  );
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || "python");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const [resumes, setResumes] = useState([]);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    resumeAPI
      .list()
      .then((res) => setResumes(res.data.resumes || []))
      .catch(() => {});
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const skills = skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await userAPI.updateProfile({
        fullName,
        education,
        profilePicture,
        skills,
        preferredField,
        preferredLanguage,
        ...(newPassword ? { currentPassword, newPassword } : {}),
      });
      await refreshProfile();
      setCurrentPassword("");
      setNewPassword("");
      showToast("Profile updated successfully.", "success");
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to update profile."), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadResume = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await resumeAPI.upload(file);
      setResumes((prev) => [res.data.resume, ...prev]);
      showToast("Resume uploaded and analyzed!", "success");
    } catch (err) {
      showToast(getApiErrorMessage(err, "Resume upload failed."), "error");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleDeleteResume = async (id) => {
    try {
      await resumeAPI.remove(id);
      setResumes((prev) => prev.filter((r) => r._id !== id));
      showToast("Resume deleted.", "success");
    } catch (err) {
      showToast(getApiErrorMessage(err, "Failed to delete resume."), "error");
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="pb-4 border-b border-border">
        <span className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1">
          <span className="w-6 h-px bg-foreground/30" /> Account
        </span>
        <h1 className="text-3xl sm:text-4xl font-display tracking-tight">My Profile</h1>
        <p className="text-sm text-muted-foreground">
          Manage your candidate profile, skills, password, and uploaded resumes
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-card border border-border p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
              Email Address
            </label>
            <input
              type="email"
              disabled
              value={user?.email || ""}
              className="w-full px-3.5 py-2.5 bg-muted border border-border text-sm text-muted-foreground rounded"
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
              Education
            </label>
            <input
              type="text"
              value={education}
              onChange={(e) => setEducation(e.target.value)}
              placeholder="B.Tech in Computer Science & Engineering"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
              Profile Picture URL (Optional)
            </label>
            <input
              type="url"
              value={profilePicture}
              onChange={(e) => setProfilePicture(e.target.value)}
              placeholder="https://..."
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
              Preferred Technical Field
            </label>
            <select
              value={preferredField}
              onChange={(e) => setPreferredField(e.target.value)}
              className={INPUT_CLASS}
            >
              {TECHNICAL_FIELDS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
              Preferred Programming Language
            </label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className={INPUT_CLASS}
            >
              {PROGRAMMING_LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
            Technical Skills (comma-separated)
          </label>
          <input
            type="text"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="React, Node.js, Java, Spring Boot, SQL, Python"
            className={INPUT_CLASS}
          />
        </div>

        <div className="pt-4 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
              Current Password (to change)
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono uppercase text-muted-foreground mb-1.5">
              New Password
            </label>
            <input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-foreground hover:bg-foreground/90 text-background text-sm font-semibold transition"
          >
            <Save className="w-4 h-4" /> {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>

      {/* Resumes Management */}
      <div className="bg-card border border-border p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-display text-2xl">Uploaded Resumes</h2>
            <p className="text-xs font-mono text-muted-foreground">
              Delete any resume to remove its extracted metadata
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-foreground text-background hover:bg-foreground/90 text-xs font-semibold cursor-pointer transition">
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>{uploading ? "Analyzing..." : "Upload Resume"}</span>
            <input type="file" accept=".pdf,.docx" className="hidden" onChange={handleUploadResume} />
          </label>
        </div>

        {resumes.length === 0 ? (
          <p className="text-xs font-mono text-muted-foreground">No resumes uploaded yet.</p>
        ) : (
          <div className="space-y-2.5">
            {resumes.map((r) => (
              <div
                key={r._id}
                className="flex items-center justify-between p-3.5 bg-background border border-border"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="w-5 h-5 text-[var(--accent-pink-text)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{r.fileName}</p>
                    <p className="text-xs font-mono text-muted-foreground truncate">
                      {(r.extractedSkills || []).slice(0, 8).join(", ")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteResume(r._id)}
                  className="p-2 text-rose-500 dark:text-rose-300 hover:bg-rose-500/10"
                  aria-label="Delete resume"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
