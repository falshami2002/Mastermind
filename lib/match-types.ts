import type { GameModeId } from "@/lib/game-modes";

export type MatchStatus = "active" | "finished";

export type MatchPhase =
  | "prompt"
  | "open"
  | "answering"
  | "steal"
  | "reveal"
  | "between"
  | "finished";

export type MatchPlayer = {
  id: string;
  match_id: string;
  lobby_player_id: string;
  user_id: string;
  display_name: string;
  seat: number;
  score: number;
};

export type MatchPromptPayload = {
  crests?: string[];
  revealed?: number;
  activeOrRetired?: "active" | "retired";
  category?: string;
  bid?: number;
  bidder_id?: string;
  lives?: Record<string, number>;
  passes?: Record<string, number>;
  used_answers?: string[];
  words?: string[];
  stream_started_at?: string;
  /** False while Buzzer / Career Paths still have hidden words or clubs. */
  stream_complete?: boolean;
  battery_player_id?: string;
  /** Question bank ids already used this match (avoid repeats). */
  used_question_ids?: string[];
  question_id?: string;
  /** One-question Buzzer tiebreaker after a tied two-mode series. */
  sudden_death?: boolean;
};

/** Client-safe match snapshot (no answer key). */
export type MatchPublic = {
  id: string;
  lobby_id: string;
  mode: GameModeId;
  status: MatchStatus;
  phase: MatchPhase;
  question_index: number;
  question_total: number;
  prompt_text: string;
  prompt_payload: MatchPromptPayload;
  buzz_player_id: string | null;
  answering_player_id: string | null;
  phase_ends_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  players: MatchPlayer[];
  your_player_id?: string | null;
};

export type MatchRow = MatchPublic & {
  answer_key: string;
};

export type QuestionBankRow = {
  id: string;
  mode: GameModeId;
  prompt_text: string;
  answer_key: string;
  payload: MatchPromptPayload;
};
