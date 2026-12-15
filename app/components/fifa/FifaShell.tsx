import type { ReactNode } from "react";
import type { DockedNavProps } from "@/app/components/fifa/DockedNav";
import { DockedNav } from "@/app/components/fifa/DockedNav";
import { FIFA_ART } from "@/app/theme/fifa";

type Props = {
  children: ReactNode;
  active?: DockedNavProps["active"];
  contentClassName?: string;
};

export function FifaShell({
  children,
  active = "home",
  contentClassName = "",
}: Props) {
  return (
    <div className="fifa-shell relative min-h-screen w-full text-[var(--fifa-text)]">
      <div
        aria-hidden
        className="fixed inset-x-0 bottom-0 z-0 h-[100vh] bg-bottom bg-no-repeat"
        style={{
          backgroundImage: `url(${FIFA_ART.grass})`,
          backgroundSize: "cover",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.28) 26%, rgba(0,0,0,0.08) 55%, rgba(0,0,0,0.12) 75%, rgba(0,0,0,0.55) 100%)",
        }}
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        {/* Center the whole composition when short; scroll normally when tall. */}
        <div className="my-auto w-full py-6 md:py-10">
          <DockedNav active={active} />
          <div
            className={`mx-auto w-full max-w-[1280px] px-6 pt-4 pb-4 ${contentClassName}`}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
