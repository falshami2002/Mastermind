export type GameModeId =
  | "lies"
  | "buzzer"
  | "what-do-you-know"
  | "twenty-questions"
  | "career-paths";

export type GameMode = {
  id: GameModeId;
  slug: GameModeId;
  name: string;
  shortName: string;
  tagline: string;
  summary: string;
  rules: string[];
  phases: string[];
  accent: string;
  artKey: "ball" | "skills" | "totw" | "messi";
};

export const GAME_MODES: GameMode[] = [
  {
    id: "lies",
    slug: "lies",
    name: "Lies",
    shortName: "LIES",
    tagline: "Bid. Call. Prove it.",
    summary:
      "Bid how many you can name. Opponent can raise with “lie.” Hit your bid in 30 seconds to score.",
    rules: [
      "Host reads a “how many can you name?” prompt.",
      "Players bid a number; either can raise (“lie”).",
      "The final bidder must list that many answers in 30s.",
      "Hit the bid to take the point; miss and it goes the other way.",
    ],
    phases: ["Prompt", "Bidding", "Prove it", "Score"],
    accent: "#F6C945",
    artKey: "skills",
  },
  {
    id: "buzzer",
    slug: "buzzer",
    name: "Buzzer",
    shortName: "BUZZER",
    tagline: "10 rapid-fire. First buzz wins the chance.",
    summary:
      "Ten quick questions stream word by word. Buzz first to answer; wrong gives your opponent one steal chance.",
    rules: [
      "Ten rapid-fire football questions.",
      "Words stream onto the board one by one — buzz anytime.",
      "First buzz locks the board for that player.",
      "Correct = point. Wrong = opponent gets one chance.",
    ],
    phases: ["Stream", "Buzz lock", "Answer", "Steal"],
    accent: "#FF9F1A",
    artKey: "ball",
  },
  {
    id: "what-do-you-know",
    slug: "what-do-you-know",
    name: "What Do You Know",
    shortName: "WDYK",
    tagline: "Category tennis. Lives on the line.",
    summary:
      "Trade answers in a category under 5 seconds. Three lives and one pass each.",
    rules: [
      "A category is announced (players, clubs, trophies…).",
      "Players alternate answers with a 5s clock.",
      "Each has 3 lives and 1 pass.",
      "Last player standing (or most lives if the category clears) takes the point.",
    ],
    phases: ["Category", "Serve", "Return", "Lives"],
    accent: "#5BD39A",
    artKey: "totw",
  },
  {
    id: "twenty-questions",
    slug: "twenty-questions",
    name: "20 Questions",
    shortName: "20Q",
    tagline: "Solo battery. Every correct counts.",
    summary:
      "Timed run of ~20 questions each. Correct answers are a point; often decides the match.",
    rules: [
      "Each player faces a timed set (~20 questions).",
      "Type or lock answers before the clock hits zero.",
      "Correct = 1 point. Wrong / timeout = 0.",
      "Scores stack into the match total.",
    ],
    phases: ["Your turn", "Question", "Lock in", "Swap"],
    accent: "#7EB6FF",
    artKey: "messi",
  },
  {
    id: "career-paths",
    slug: "career-paths",
    name: "Career Paths",
    shortName: "PATHS",
    tagline: "Crests in order. Buzz when you know.",
    summary:
      "Active or retired is announced. Crests reveal one by one. Buzz to name the player; wrong steals the rest of the path.",
    rules: [
      "Host states whether the player is active or retired.",
      "Club crests appear one by one in career order.",
      "Buzz anytime to guess the player.",
      "Wrong guess → opponent hears the rest of the path, then answers.",
    ],
    phases: ["Active / retired", "Reveal", "Buzz", "Steal path"],
    accent: "#E8A0BF",
    artKey: "totw",
  },
];

export function getGameMode(slug: string): GameMode | undefined {
  return GAME_MODES.find((mode) => mode.slug === slug);
}

export function isGameModeId(value: string): value is GameModeId {
  return GAME_MODES.some((mode) => mode.id === value);
}
