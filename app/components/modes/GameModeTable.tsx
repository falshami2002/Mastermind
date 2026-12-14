"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { Panel } from "@/app/components/fifa/Panel";
import { FIFA_COLORS } from "@/app/theme/fifa";
import type { GameMode } from "@/lib/game-modes";

type Props = {
  mode: GameMode;
};

type DemoPhase =
  | "idle"
  | "live"
  | "buzzed"
  | "steal"
  | "scored"
  | "missed"
  | "void";

const DEMO_PROMPTS: Record<string, string> = {
  lies: "How many Premier League clubs can you name that have won the FA Cup?",
  buzzer: "Who scored the winner in the 2014 World Cup final?",
  "what-do-you-know": "Category: Ballon d’Or winners since 2000",
  "twenty-questions": "Which club did Mo Salah leave for Liverpool?",
  "career-paths": "Active or retired: Active",
};

const CAREER_CRESTS = ["Benfica", "Monaco", "Atl. Madrid", "Chelsea", "PSG"];

export function GameModeTable({ mode }: Props) {
  const [phase, setPhase] = useState<DemoPhase>("idle");
  const [bid, setBid] = useState(8);
  const [answer, setAnswer] = useState("");
  const [livesYou, setLivesYou] = useState(3);
  const [livesOpp, setLivesOpp] = useState(3);
  const [passLeft, setPassLeft] = useState(1);
  const [crestIndex, setCrestIndex] = useState(0);
  const [scoreYou, setScoreYou] = useState(0);
  const [scoreOpp, setScoreOpp] = useState(0);
  const [qIndex, setQIndex] = useState(1);
  const [status, setStatus] = useState(
    "UI preview — start a 1v1 lobby match for the live board."
  );

  const prompt = DEMO_PROMPTS[mode.id] ?? mode.tagline;

  const phaseLabel = useMemo(() => {
    if (phase === "idle") {
      return mode.phases[0] ?? "Ready";
    }
    if (phase === "live") {
      return mode.phases[1] ?? "Live";
    }
    if (phase === "buzzed") {
      return "Your answer";
    }
    if (phase === "steal") {
      return "Opponent steal";
    }
    if (phase === "scored") {
      return "Point you";
    }
    if (phase === "missed") {
      return "Point opponent";
    }
    return "No point";
  }, [mode.phases, phase]);

  function resetBoard() {
    setPhase("idle");
    setAnswer("");
    setBid(8);
    setLivesYou(3);
    setLivesOpp(3);
    setPassLeft(1);
    setCrestIndex(0);
    setScoreYou(0);
    setScoreOpp(0);
    setQIndex(1);
    setStatus("Board reset. Start a demo round.");
  }

  function startLive() {
    setPhase("live");
    setAnswer("");
    setStatus("Round live — use the controls as if you were in match.");
  }

  function onBuzz() {
    if (phase !== "live") {
      return;
    }
    setPhase("buzzed");
    setStatus("Buzz locked. Submit an answer or miss for a steal.");
  }

  function onCorrect() {
    setScoreYou((value) => value + 1);
    setPhase("scored");
    setStatus("Correct — point to you (demo).");
  }

  function onWrong() {
    if (mode.id === "buzzer" || mode.id === "career-paths") {
      setPhase("steal");
      setStatus("Wrong — opponent gets the steal / rest of the path.");
      return;
    }
    if (mode.id === "twenty-questions") {
      setPhase("void");
      setStatus("Wrong / timeout — 0 points (demo).");
      return;
    }
    setScoreOpp((value) => value + 1);
    setPhase("missed");
    setStatus("Miss — opponent point (demo).");
  }

  function onStealCorrect() {
    setScoreOpp((value) => value + 1);
    setPhase("missed");
    setStatus("Steal lands — opponent takes the point.");
  }

  function revealNextCrest() {
    setCrestIndex((value) => Math.min(value + 1, CAREER_CRESTS.length - 1));
  }

  return (
    <div className="grid grid-cols-12 gap-5">
      <Panel className="col-span-12 lg:col-span-8" hoverLift={false}>
        <div className="flex flex-col gap-5 p-6 md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p
                className="text-[11px] tracking-[0.2em] uppercase"
                style={{ color: mode.accent }}
              >
                Match table · UI only
              </p>
              <h2 className="fifa-display mt-1 text-4xl text-white md:text-5xl">
                {mode.shortName}
              </h2>
              <p
                className="mt-2 max-w-xl text-sm"
                style={{ color: FIFA_COLORS.sub }}
              >
                {mode.summary}
              </p>
            </div>
            <div className="flex items-center gap-3 border border-white/15 bg-black/35 px-4 py-3">
              <ScoreChip label="You" value={scoreYou} />
              <span className="text-white/40">–</span>
              <ScoreChip label="Opp" value={scoreOpp} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {mode.phases.map((label) => (
              <span
                className="border border-white/15 bg-black/30 px-2.5 py-1 text-[10px] tracking-[0.14em] text-white/70 uppercase"
                key={label}
              >
                {label}
              </span>
            ))}
          </div>

          <div
            className="border px-4 py-3 text-sm"
            style={{
              borderColor: `${mode.accent}55`,
              background: "rgba(0,0,0,.35)",
              color: FIFA_COLORS.sub,
            }}
          >
            <span className="mr-2 tracking-[0.14em] text-white/80 uppercase">
              Phase
            </span>
            {phaseLabel}
            <span className="mx-2 text-white/25">·</span>
            {status}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              animate={{ opacity: 1, y: 0 }}
              className="min-h-[220px] border border-white/10 bg-black/25 p-5 md:p-6"
              exit={{ opacity: 0, y: -6 }}
              initial={{ opacity: 0, y: 8 }}
              key={`${mode.id}-${phase}-${crestIndex}-${qIndex}`}
            >
              <p className="text-[11px] tracking-[0.16em] text-white/45 uppercase">
                Prompt
              </p>
              <p className="fifa-display mt-2 text-2xl text-white md:text-3xl">
                {prompt}
              </p>

              {mode.id === "career-paths" ? (
                <div className="mt-6 flex flex-wrap gap-2">
                  {CAREER_CRESTS.slice(0, crestIndex + 1).map((club) => (
                    <span
                      className="border border-white/20 bg-[#141820] px-3 py-2 text-xs font-semibold tracking-[0.12em] text-white uppercase"
                      key={club}
                    >
                      {club}
                    </span>
                  ))}
                  {crestIndex < CAREER_CRESTS.length - 1 ? (
                    <span className="border border-dashed border-white/20 px-3 py-2 text-xs tracking-[0.12em] text-white/40 uppercase">
                      Next crest…
                    </span>
                  ) : null}
                </div>
              ) : null}

              {mode.id === "lies" && phase !== "idle" ? (
                <p className="mt-4 text-sm text-white/80">
                  Current bid:{" "}
                  <span className="font-semibold text-[var(--fifa-gold-1)]">
                    {bid}
                  </span>
                </p>
              ) : null}

              {mode.id === "what-do-you-know" ? (
                <div className="mt-5 flex flex-wrap gap-4 text-sm">
                  <span className="text-white/80">
                    Your lives{" "}
                    <strong style={{ color: FIFA_COLORS.success }}>
                      {livesYou}
                    </strong>
                  </span>
                  <span className="text-white/80">
                    Opp lives{" "}
                    <strong style={{ color: FIFA_COLORS.danger }}>
                      {livesOpp}
                    </strong>
                  </span>
                  <span className="text-white/50">Passes left {passLeft}</span>
                </div>
              ) : null}

              {mode.id === "twenty-questions" ? (
                <p className="mt-4 text-sm text-white/70">
                  Question {qIndex} / 20 · demo battery
                </p>
              ) : null}

              {phase === "buzzed" || phase === "steal" ? (
                <div className="mt-5 max-w-md">
                  <FifaField
                    label={
                      phase === "steal" ? "Opponent answer" : "Your answer"
                    }
                    onChange={(event) => setAnswer(event.target.value)}
                    placeholder="Type a name…"
                    value={answer}
                  />
                </div>
              ) : null}
            </motion.div>
          </AnimatePresence>

          <div className="flex flex-wrap gap-3">
            {phase === "idle" ? (
              <FifaButton onClick={startLive} variant="solid">
                Start demo round
              </FifaButton>
            ) : null}

            {phase === "live" &&
            (mode.id === "buzzer" || mode.id === "career-paths") ? (
              <FifaButton onClick={onBuzz} variant="solid">
                Buzz
              </FifaButton>
            ) : null}

            {phase === "live" && mode.id === "career-paths" ? (
              <FifaButton onClick={revealNextCrest} variant="ghost">
                Reveal next crest
              </FifaButton>
            ) : null}

            {phase === "live" && mode.id === "lies" ? (
              <>
                <FifaButton
                  onClick={() => setBid((value) => value + 1)}
                  variant="ghost"
                >
                  Raise bid
                </FifaButton>
                <FifaButton onClick={onCorrect} variant="solid">
                  Hit bid
                </FifaButton>
                <FifaButton onClick={onWrong} variant="ghost">
                  Miss bid
                </FifaButton>
              </>
            ) : null}

            {phase === "live" && mode.id === "what-do-you-know" ? (
              <>
                <FifaButton
                  onClick={() => {
                    setLivesOpp((value) => Math.max(0, value - 1));
                    setStatus("Opponent drops a life (demo).");
                  }}
                  variant="solid"
                >
                  Opp miss
                </FifaButton>
                <FifaButton
                  onClick={() => {
                    setLivesYou((value) => Math.max(0, value - 1));
                    setStatus("You drop a life (demo).");
                  }}
                  variant="ghost"
                >
                  You miss
                </FifaButton>
                <FifaButton
                  disabled={passLeft < 1}
                  onClick={() => {
                    setPassLeft(0);
                    setStatus("Pass used.");
                  }}
                  variant="ghost"
                >
                  Pass
                </FifaButton>
              </>
            ) : null}

            {phase === "live" && mode.id === "twenty-questions" ? (
              <>
                <FifaButton
                  onClick={() => {
                    onCorrect();
                    setQIndex((value) => Math.min(20, value + 1));
                  }}
                  variant="solid"
                >
                  Correct
                </FifaButton>
                <FifaButton
                  onClick={() => {
                    onWrong();
                    setQIndex((value) => Math.min(20, value + 1));
                  }}
                  variant="ghost"
                >
                  Wrong / timeout
                </FifaButton>
              </>
            ) : null}

            {phase === "buzzed" ? (
              <>
                <FifaButton onClick={onCorrect} variant="solid">
                  Mark correct
                </FifaButton>
                <FifaButton onClick={onWrong} variant="ghost">
                  Mark wrong
                </FifaButton>
              </>
            ) : null}

            {phase === "steal" ? (
              <>
                <FifaButton
                  onClick={() => {
                    if (mode.id === "career-paths") {
                      setCrestIndex(CAREER_CRESTS.length - 1);
                    }
                    onStealCorrect();
                  }}
                  variant="solid"
                >
                  Steal hits
                </FifaButton>
                <FifaButton
                  onClick={() => {
                    setPhase("void");
                    setStatus("Steal misses — no point (demo).");
                  }}
                  variant="ghost"
                >
                  Steal misses
                </FifaButton>
              </>
            ) : null}

            {phase === "scored" || phase === "missed" || phase === "void" ? (
              <FifaButton onClick={startLive} variant="solid">
                Next demo beat
              </FifaButton>
            ) : null}

            <FifaButton onClick={resetBoard} variant="ghost">
              Reset
            </FifaButton>
          </div>
        </div>
      </Panel>

      <Panel className="col-span-12 lg:col-span-4" hoverLift={false}>
        <div className="flex h-full flex-col gap-5 p-6 md:p-7">
          <div>
            <h3 className="fifa-display text-2xl tracking-[0.08em] text-white">
              RULES
            </h3>
            <p className="mt-1 text-sm" style={{ color: FIFA_COLORS.sub }}>
              How this mode plays in SDS-style 1v1.
            </p>
          </div>
          <ol className="flex flex-col gap-3">
            {mode.rules.map((rule, index) => (
              <li className="flex gap-3 text-sm text-white/85" key={rule}>
                <span
                  className="fifa-display text-lg leading-none"
                  style={{ color: mode.accent }}
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>{rule}</span>
              </li>
            ))}
          </ol>
          <div
            className="mt-auto border-t border-white/10 pt-4 text-xs leading-relaxed"
            style={{ color: FIFA_COLORS.sub }}
          >
            Demo controls only. Live scoring, timers, and question banks land
            with the match engine.
          </div>
        </div>
      </Panel>
    </div>
  );
}

function ScoreChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-center">
      <div className="text-[10px] tracking-[0.16em] text-white/45 uppercase">
        {label}
      </div>
      <div className="fifa-display text-3xl text-white">{value}</div>
    </div>
  );
}
