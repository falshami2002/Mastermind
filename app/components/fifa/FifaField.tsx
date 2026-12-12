import type { InputHTMLAttributes, ReactNode } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: ReactNode;
};

export function FifaField({
  label,
  hint,
  className = "",
  id,
  ...props
}: Props) {
  const inputId = id ?? props.name ?? label.toLowerCase().replace(/\s+/gu, "-");

  return (
    <label className="flex w-full flex-col gap-1.5" htmlFor={inputId}>
      <span className="text-[11px] font-semibold tracking-[0.16em] text-[var(--fifa-sub)] uppercase">
        {label}
      </span>
      <input
        className={[
          "w-full bg-black/35 border border-white/15 px-3 py-2.5 text-sm text-white",
          "placeholder:text-white/35 outline-none transition-colors",
          "focus:border-[var(--fifa-gold-1)] focus:ring-1 focus:ring-[var(--fifa-gold-1)]/40",
          className,
        ].join(" ")}
        id={inputId}
        {...props}
      />
      {hint ? (
        <span className="text-xs text-[var(--fifa-sub)]">{hint}</span>
      ) : null}
    </label>
  );
}
