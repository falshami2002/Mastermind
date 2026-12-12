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
          <img alt="" className="h-10 w-10" src={FIFA_ART.crest} />
          <span className="fifa-display text-2xl tracking-[0.12em] text-white">
            MASTERMIND
          </span>
        </div>
        <div className="fifa-display mt-4 text-[56px] leading-none text-white">
          5-2
        </div>
        <div className="mt-6 text-sm tracking-[0.14em] text-white/80 uppercase">
          Form
        </div>
        <div className="mt-1 flex items-center gap-3 text-xs font-semibold text-white">
          <span className="bg-black/30 px-2 py-0.5">▲ 5</span>
          <span className="bg-black/30 px-2 py-0.5">▼ 1</span>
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
        <div className="relative z-10 col-span-12 p-6 md:col-span-7 md:p-8">
          <h3 className="fifa-display text-3xl tracking-[0.08em] text-white">
            HEAD TO HEAD
          </h3>
          <div
            className="mt-2 text-sm tracking-[0.12em] uppercase"
            style={{ color: FIFA_COLORS.sub }}
          >
            Play Against a Friend
          </div>

          <div className="mt-6 flex items-center gap-4">
            <div className="text-xl font-bold text-white/90">250</div>
            <div className="text-sm tracking-[0.12em] text-white/70">
              LEVEL 1
            </div>
          </div>

          <div
            className="mt-6 text-sm leading-relaxed"
            style={{ color: FIFA_COLORS.sub }}
          >
            Play head to head matches with your friends in a variety of game
            modes and test your knowledge.
          </div>

          <div className="mt-6 flex gap-3">
            <Link
              className={[
                "text-sm font-semibold px-4 py-2 uppercase tracking-[0.08em] transition-colors duration-200",
                "bg-[#141820]/85 border border-yellow-400/70 text-yellow-300",
                "hover:bg-white hover:border-white hover:text-black",
                "shadow-sm hover:shadow",
              ].join(" ")}
              href="/dashboard?mode=create"
            >
              Create
            </Link>
            <Link
              className={[
                "text-sm font-semibold px-4 py-2 uppercase tracking-[0.08em] transition-colors duration-200",
                "bg-[#141820]/85 border border-yellow-400/70 text-yellow-300",
                "hover:bg-white hover:border-white hover:text-black",
                "shadow-sm hover:shadow",
              ].join(" ")}
              href="/dashboard?mode=join"
            >
              Join
            </Link>
          </div>
        </div>

        <div className="relative col-span-12 min-h-[180px] md:col-span-5 md:min-h-[220px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            src={FIFA_ART.ball}
          />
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

function SmallCard({
  title,
  subtitle,
  art,
}: {
  title: string;
  subtitle: string;
  art: string;
}) {
  return (
    <Panel className="col-span-12 md:col-span-6" dim>
      <div className="grid grid-cols-12">
        <div className="col-span-7 p-6 md:p-8">
          <h4 className="fifa-display text-2xl tracking-[0.08em] text-white">
            {title}
          </h4>
          <p
            className="mt-2 text-sm leading-relaxed"
            style={{ color: FIFA_COLORS.sub }}
          >
            {subtitle}
          </p>
        </div>
        <div className="relative col-span-5 min-h-[150px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            src={art}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, transparent, rgba(0,0,0,.35))",
            }}
          />
        </div>
      </div>
      <div className="absolute right-4 bottom-2 flex items-center gap-1">
        <span className="h-2 w-2 bg-white/30" />
        <span className="h-2 w-2 bg-white/30" />
        <span className="h-2 w-2 bg-white" />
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
          art={FIFA_ART.skills}
          subtitle="Take rapid fire quizzes to sharpen your knowledge."
          title="COMING SOON"
        />
        <SmallCard
          art={FIFA_ART.totw}
          subtitle="Compete against up to 3 friends at a time."
          title="COMING SOON"
        />
      </main>
    </FifaShell>
  );
}
