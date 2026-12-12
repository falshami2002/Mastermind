import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "gold" | "ghost" | "solid";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: Variant;
};

const VARIANT_CLASS: Record<Variant, string> = {
  gold: [
    "bg-[#141820]/90 border border-[color:var(--fifa-gold-1)]/70 text-[var(--fifa-gold-1)]",
    "hover:bg-white hover:border-white hover:text-black",
    "disabled:opacity-45 disabled:hover:bg-[#141820]/90 disabled:hover:border-[color:var(--fifa-gold-1)]/70 disabled:hover:text-[var(--fifa-gold-1)]",
  ].join(" "),
  ghost: [
    "bg-transparent border border-white/25 text-white/90",
    "hover:border-[var(--fifa-gold-1)] hover:text-[var(--fifa-gold-1)]",
    "disabled:opacity-45",
  ].join(" "),
  solid: [
    "bg-[linear-gradient(90deg,var(--fifa-gold-1),var(--fifa-gold-2))] border border-transparent text-black",
    "hover:brightness-110",
    "disabled:opacity-45 disabled:hover:brightness-100",
  ].join(" "),
};

export function FifaButton({
  children,
  variant = "gold",
  className = "",
  type = "button",
  ...props
}: Props) {
  return (
    <button
      className={[
        "inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold uppercase tracking-[0.08em]",
        "transition-colors duration-200 shadow-sm",
        VARIANT_CLASS[variant],
        className,
      ].join(" ")}
      type={type}
      {...props}
    >
      {children}
    </button>
  );
}
