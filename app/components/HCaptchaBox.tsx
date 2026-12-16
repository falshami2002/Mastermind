"use client";

import HCaptcha from "@hcaptcha/react-hcaptcha";
import { useRef } from "react";
import { getHcaptchaSiteKey } from "@/lib/supabase/hcaptcha";

type HCaptchaBoxProps = {
  onVerify: (token: string) => void;
  onExpire?: () => void;
  className?: string;
  /** Bump after a token is spent so the widget can issue a fresh one. */
  resetKey?: number | string;
};

export function HCaptchaBox({
  onVerify,
  onExpire,
  className,
  resetKey = 0,
}: HCaptchaBoxProps) {
  const ref = useRef<HCaptcha>(null);
  const siteKey = getHcaptchaSiteKey();

  return (
    <div className={className ?? "flex justify-center"}>
      <HCaptcha
        key={resetKey}
        onExpire={() => {
          const captcha = ref.current;
          if (captcha) {
            captcha.resetCaptcha();
          }
          onExpire?.();
        }}
        onVerify={onVerify}
        ref={ref}
        sitekey={siteKey}
        theme="dark"
      />
    </div>
  );
}
