import { AlertTriangle } from "lucide-react";

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = true,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="max-w-md w-full bg-card text-card-foreground border border-border p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <div
            className={`p-2.5 border shrink-0 ${
              danger
                ? "border-rose-500/30 bg-rose-500/15 text-rose-500 dark:text-rose-300"
                : "border-[#eca8d6]/40 bg-[#eca8d6]/12 text-[var(--accent-pink-text)]"
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-2xl font-display tracking-tight text-foreground">{title}</h3>
            <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">{message}</p>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-2 rounded-full text-xs font-medium border border-border hover:bg-accent transition"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-5 py-2 rounded-full text-xs font-semibold text-white transition ${
              danger
                ? "bg-rose-600 hover:bg-rose-500"
                : "bg-foreground text-background hover:bg-foreground/90"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
