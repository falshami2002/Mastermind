import type HCaptcha from "@hcaptcha/react-hcaptcha";

/** Public hCaptcha site key (safe to ship). Override with env if rotated. */
const DEFAULT_SITE_KEY = "01a4ce7a-47ee-426c-b04c-69d2904cd1f0";

export function getHcaptchaSiteKey(): string {
  return process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY?.trim() || DEFAULT_SITE_KEY;
}

export function isHcaptchaConfigured(): boolean {
  return getHcaptchaSiteKey().length > 0;
}

/** Supabase docs call `captcha.current.resetCaptcha()`; no-op if unmounted. */
export function resetHcaptcha(widget: HCaptcha | null): void {
  if (widget) {
    widget.resetCaptcha();
  }
}

export class CaptchaRequiredError extends Error {
  readonly code = "captcha_required" as const;

  constructor(message = "Complete the captcha to continue.") {
    super(message);
    this.name = "CaptchaRequiredError";
  }
}

export function isCaptchaRequiredError(error: unknown): boolean {
  return (
    error instanceof CaptchaRequiredError ||
    (error instanceof Error && error.name === "CaptchaRequiredError")
  );
}
