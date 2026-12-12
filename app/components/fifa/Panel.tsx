"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { FIFA_COLORS } from "@/app/theme/fifa";

type Props = {
  children: ReactNode;
  className?: string;
  dim?: boolean;
  /** Home-style lift + gold wash. Disable on forms so text stays readable. */
  hoverLift?: boolean;
};

export function Panel({
  children,
  className = "",
  dim = false,
  hoverLift = true,
}: Props) {
  return (
    <motion.div
      className={`relative isolate overflow-hidden border ${hoverLift ? "group" : ""} ${className}`}
      style={{
        borderColor: FIFA_COLORS.line,
        background: `linear-gradient(135deg, ${dim ? FIFA_COLORS.panelDim : FIFA_COLORS.panel}, #0F1319)`,
        boxShadow: "0 1px 0 rgba(255,255,255,0.03)",
      }}
      whileHover={hoverLift ? { y: -1 } : undefined}
    >
      {hoverLift ? (
        <div
          className="pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
          style={{
            background: `linear-gradient(135deg, ${FIFA_COLORS.gold1}, ${FIFA_COLORS.gold2})`,
          }}
        />
      ) : null}
      <div className="relative z-10">{children}</div>
    </motion.div>
  );
}
