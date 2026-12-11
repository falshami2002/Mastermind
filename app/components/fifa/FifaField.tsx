import type { InputHTMLAttributes, ReactNode } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: ReactNode;
};

export function FifaField({ label, hint, className = "", id, ...props }: Props) {
  const inputId = id ?? props.name ?? label.toLowerCase().replace(/\s+/g, "-");

  return (
    <label className="flex flex-col gap-1.5 w-full" htmlFor={inputId}>
      <span className="text-[11px] uppercase tracking-[0.16em] text-[var(--fifa-sub)] font-semibold">
        {label}
      </span>
      <input
        id={inputId}
        className={[
          "w-full bg-black/35 border border-white/15 px-3 py-2.5 text-sm text-white",
          "placeholder:text-white/35 outline-none transition-colors",
          "focus:border-[var(--fifa-gold-1)] focus:ring-1 focus:ring-[var(--fifa-gold-1)]/40",
          className,
        ].join(" ")}
        {...props}
      />
      {hint ? <span className="text-xs text-[var(--fifa-sub)]">{hint}</span> : null}
    </label>
  );
}
