export function BrandLogo({
  inverted = false,
  size = "md",
  className = "",
  qubiqClassName = "",
  aiClassName = "",
}) {
  const sizeStyles = {
    sm: {
      qubiq: "text-xl",
      ai: "text-[11px]",
    },
    md: {
      qubiq: "text-2xl",
      ai: "text-xs",
    },
  };

  const current = sizeStyles[size] || sizeStyles.md;

  return (
    <span className={`inline-flex items-baseline gap-1.5 select-none ${className}`}>
      <span
        className={`font-display tracking-tight leading-none ${current.qubiq} ${
          inverted ? "text-white" : "text-foreground"
        } ${qubiqClassName}`}
      >
        Qubiq
      </span>
      <span
        className={`font-sans font-semibold tracking-wider uppercase leading-none ${current.ai} ${
          inverted ? "text-[#E8A5CD]" : "text-[#B84D8C] dark:text-[#E8A5CD]"
        } ${aiClassName}`}
      >
        AI
      </span>
    </span>
  );
}
