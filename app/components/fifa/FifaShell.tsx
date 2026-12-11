import type { ReactNode } from "react";
import { FIFA_ART } from "@/app/theme/fifa";
import { DockedNav, type DockedNavProps } from "@/app/components/fifa/DockedNav";

type Props = {
  children: ReactNode;
  active?: DockedNavProps["active"];
  contentClassName?: string;
};

export function FifaShell({ children, active = "home", contentClassName = "" }: Props) {
  return (
    <div className="fifa-shell relative min-h-screen w-full text-[var(--fifa-text)]">
      <div
        className="fixed inset-x-0 bottom-0 h-[100vh] bg-no-repeat bg-bottom z-0"
        style={{ backgroundImage: `url(${FIFA_ART.grass})`, backgroundSize: "cover" }}
        aria-hidden
      />
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.28) 26%, rgba(0,0,0,0.08) 55%, rgba(0,0,0,0.12) 75%, rgba(0,0,0,0.55) 100%)",
        }}
        aria-hidden
      />

      <div className="relative z-10 flex flex-col min-h-screen">
        <DockedNav active={active} />
        <div className={`mx-auto w-full max-w-[1280px] flex-1 px-6 pb-10 pt-2 ${contentClassName}`}>
          {children}
        </div>
      </div>
    </div>
  );
}
