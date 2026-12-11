"use client";

import Link from "next/link";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { FIFA_ART, FIFA_COLORS } from "@/app/theme/fifa";

function KickOffCard() {
  return (
    <Panel className="col-span-12 md:col-span-6">
      <div className="p-6 md:p-8">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={FIFA_ART.crest} alt="" className="w-10 h-10" />
          <span className="fifa-display text-2xl tracking-[0.12em] text-white">MASTERMIND</span>
        </div>
        <div className="mt-4 fifa-display text-[56px] leading-none text-white">5-2</div>
        <div className="mt-6 text-sm uppercase tracking-[0.14em] text-white/80">Form</div>
        <div className="mt-1 flex items-center gap-3 text-xs font-semibold text-white">
          <span className="px-2 py-0.5 bg-black/30">▲ 5</span>
          <span className="px-2 py-0.5 bg-black/30">▼ 1</span>
          <span>W/D/W/W/W</span>
        </div>
      </div>
    </Panel>
  );
}

function CatalogueCard() {
  return (
    <Panel className="col-span-12 md:col-span-6">
      <div className="grid grid-cols-12">
        <div className="col-span-12 md:col-span-7 p-6 md:p-8 relative z-10">
          <h3 className="fifa-display text-3xl tracking-[0.08em] text-white">HEAD TO HEAD</h3>
          <div
            className="mt-2 text-sm uppercase tracking-[0.12em]"
            style={{ color: FIFA_COLORS.sub }}
          >
            Play Against a Friend
          </div>

          <div className="mt-6 flex items-center gap-4">
            <div className="text-white/90 font-bold text-xl">250</div>
            <div className="text-white/70 text-sm tracking-[0.12em]">LEVEL 1</div>
          </div>

          <div className="mt-6 text-sm leading-relaxed" style={{ color: FIFA_COLORS.sub }}>
            Play head to head matches with your friends in a variety of game modes and test your
            knowledge.
          </div>

          <div className="mt-6 flex gap-3">
            <Link
              href="/dashboard?mode=create"
              className={[
                "text-sm font-semibold px-4 py-2 uppercase tracking-[0.08em] transition-colors duration-200",
                "bg-[#141820]/85 border border-yellow-400/70 text-yellow-300",
                "hover:bg-white hover:border-white hover:text-black",
                "shadow-sm hover:shadow",
              ].join(" ")}
            >
              Create
            </Link>
            <Link
              href="/dashboard?mode=join"
              className={[
                "text-sm font-semibold px-4 py-2 uppercase tracking-[0.08em] transition-colors duration-200",
                "bg-[#141820]/85 border border-yellow-400/70 text-yellow-300",
                "hover:bg-white hover:border-white hover:text-black",
                "shadow-sm hover:shadow",
              ].join(" ")}
            >
              Join
            </Link>
          </div>
        </div>

        <div className="col-span-12 md:col-span-5 relative min-h-[180px] md:min-h-[220px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={FIFA_ART.ball} alt="" className="absolute inset-0 w-full h-full object-cover" />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(500px 400px at 40% 50%, rgba(255,255,255,.05), transparent 60%)",
            }}
          />
        </div>
      </div>
    </Panel>
  );
}

function SmallCard({ title, subtitle, art }: { title: string; subtitle: string; art: string }) {
  return (
    <Panel className="col-span-12 md:col-span-6" dim>
      <div className="grid grid-cols-12">
        <div className="col-span-7 p-6 md:p-8">
          <h4 className="fifa-display text-2xl tracking-[0.08em] text-white">{title}</h4>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: FIFA_COLORS.sub }}>
            {subtitle}
          </p>
        </div>
        <div className="col-span-5 relative min-h-[150px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art} alt="" className="absolute inset-0 w-full h-full object-cover" />
          <div
            className="absolute inset-0"
            style={{ background: "linear-gradient(180deg, transparent, rgba(0,0,0,.35))" }}
          />
        </div>
      </div>
      <div className="absolute bottom-2 right-4 flex items-center gap-1">
        <span className="w-2 h-2 bg-white/30" />
        <span className="w-2 h-2 bg-white/30" />
        <span className="w-2 h-2 bg-white" />
      </div>
    </Panel>
  );
}

export default function HomePage() {
  return (
    <FifaShell active="home">
      <main className="grid grid-cols-12 gap-5 pt-2">
        <KickOffCard />
        <CatalogueCard />
        <SmallCard
          title="COMING SOON"
          subtitle="Take rapid fire quizzes to sharpen your knowledge."
          art={FIFA_ART.skills}
        />
        <SmallCard
          title="COMING SOON"
          subtitle="Compete against up to 3 friends at a time."
          art={FIFA_ART.totw}
        />
      </main>
    </FifaShell>
  );
}
