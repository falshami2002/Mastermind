"use client";

import HCaptcha from "@hcaptcha/react-hcaptcha";
import { useRef } from "react";
import { getHcaptchaSiteKey } from "@/lib/supabase/hcaptcha";

type HCaptchaBoxProps = {
  onVerify: (token: string) => void;
  onExpire?: () => void;
  className?: string;
};

export function HCaptchaBox({
  onVerify,
  onExpire,
  className,
}: HCaptchaBoxProps) {
  const ref = useRef<HCaptcha>(null);
  const siteKey = getHcaptchaSiteKey();

  return (
    <div className={className ?? "flex justify-center"}>
      <HCaptcha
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
