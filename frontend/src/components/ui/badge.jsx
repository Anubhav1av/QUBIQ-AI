import { cn } from "../../lib/utils";

export function Badge({ className, variant = "default", ...props }) {
  const variants = {
    default: "bg-foreground/10 text-foreground border-foreground/15",
    accent: "bg-[#eca8d6]/12 text-[var(--accent-pink-text)] border-[#eca8d6]/30",
    outline: "bg-transparent text-muted-foreground border-border",
    success: "bg-emerald-500/12 text-emerald-500 dark:text-emerald-300 border-emerald-500/25",
    warning: "bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/25",
    danger: "bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/25",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 border font-mono text-[11px] uppercase tracking-wider rounded",
        variants[variant] || variants.default,
        className
      )}
      {...props}
    />
  );
}
