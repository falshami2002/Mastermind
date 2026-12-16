"use client";

import HCaptcha from "@hcaptcha/react-hcaptcha";
import { forwardRef } from "react";
import { getHcaptchaSiteKey } from "@/lib/supabase/hcaptcha";

type HCaptchaBoxProps = {
  onVerify: (token: string) => void;
  onExpire?: () => void;
  className?: string;
};

/**
 * Thin wrapper around the official `@hcaptcha/react-hcaptcha` component
 * (same package Supabase documents). Callers should keep a ref and run
 * `ref.current.resetCaptcha()` after each Auth call — tokens are one-time.
 */
export const HCaptchaBox = forwardRef<HCaptcha, HCaptchaBoxProps>(
  function HCaptchaBox({ onVerify, onExpire, className }, ref) {
    return (
      <div className={className ?? "flex justify-center"}>
        <HCaptcha
          onExpire={onExpire}
          onVerify={onVerify}
          ref={ref}
          sitekey={getHcaptchaSiteKey()}
          theme="dark"
        />
      </div>
    );
  }
);
