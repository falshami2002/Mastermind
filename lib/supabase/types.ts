export type LobbyStatus = "open" | "full" | "in_progress" | "closed";

export type Lobby = {
  id: string;
  code: string;
  host_name: string;
  status: LobbyStatus;
  max_players: number;
  created_at: string;
  /** lobby_player.id → mode id */
  mode_votes?: Record<string, string>;
  /** Join-order modes once both seats voted */
  queued_modes?: string[];
  /** How many series matches have been started (0..2 modes, 3 = sudden death) */
  series_index?: number;
  /** Cumulative series points by lobby_player.id */
  series_scores?: Record<string, number>;
  /** Tied on points — keep Buzzer sudden death until someone scores */
  needs_sudden_death?: boolean;
  /** votes = Find match dual pick; playlist = friend multi-mode series */
  series_style?: "votes" | "playlist";
};

export type LobbyPlayer = {
  id: string;
  lobby_id: string;
  display_name: string;
  is_host: boolean;
  joined_at: string;
  /** Never exposed to browsers; RPC payloads set this to null. */
  client_id?: string | null;
  /** Auth owner; never exposed in public payloads. */
  user_id?: string | null;
};

export type LobbyWithPlayers = Lobby & {
  players: LobbyPlayer[];
  /** Present on create/join RPC responses for the calling client. */
  your_player_id?: string | null;
};

export type LeaveLobbyResult = {
  left: boolean;
  lobby: LobbyWithPlayers | null;
};

export type Database = {
  public: {
    Tables: {
      lobbies: {
        Row: Lobby;
        Insert: {
          id?: string;
          code: string;
          host_name: string;
          status?: LobbyStatus;
          max_players?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          code?: string;
          host_name?: string;
          status?: LobbyStatus;
          max_players?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      lobby_players: {
        Row: LobbyPlayer;
        Insert: {
          id?: string;
          lobby_id: string;
          display_name: string;
          is_host?: boolean;
          joined_at?: string;
          client_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          id?: string;
          lobby_id?: string;
          display_name?: string;
          is_host?: boolean;
          joined_at?: string;
          client_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "lobby_players_lobby_id_fkey";
            columns: ["lobby_id"];
            isOneToOne: false;
            referencedRelation: "lobbies";
            referencedColumns: ["id"];
          },
        ];
      };
      match_live_stream: {
        Row: {
          match_id: string;
          question_index: number;
          phase: string;
          match_version: number;
          visible_prompt: string;
          visible_crests: string[];
          stream_complete: boolean;
          revealed: number;
          updated_at: string;
        };
        Insert: {
          match_id: string;
          question_index?: number;
          phase?: string;
          match_version?: number;
          visible_prompt?: string;
          visible_crests?: string[];
          stream_complete?: boolean;
          revealed?: number;
          updated_at?: string;
        };
        Update: {
          match_id?: string;
          question_index?: number;
          phase?: string;
          match_version?: number;
          visible_prompt?: string;
          visible_crests?: string[];
          stream_complete?: boolean;
          revealed?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_lobby: {
        Args: {
          p_user_id: string;
          p_display_name: string;
          p_max_players?: number;
          p_client_id?: string;
        };
        Returns: LobbyWithPlayers;
      };
      join_lobby_by_code: {
        Args: {
          p_user_id: string;
          p_code: string;
          p_display_name: string;
          p_client_id?: string;
        };
        Returns: LobbyWithPlayers;
      };
      leave_lobby: {
        Args: {
          p_user_id: string;
          p_lobby_id: string;
          p_client_id?: string;
        };
        Returns: LeaveLobbyResult;
      };
      my_active_lobby: {
        Args: {
          p_user_id: string;
        };
        Returns: LobbyWithPlayers | null;
      };
      start_match: {
        Args: {
          p_user_id: string;
          p_lobby_id: string;
          p_mode: string;
        };
        Returns: Record<string, unknown>;
      };
      claim_buzz: {
        Args: {
          p_user_id: string;
          p_match_id: string;
          p_expected_version: number;
        };
        Returns: Record<string, unknown>;
      };
      save_match_state: {
        Args: {
          p_user_id: string;
          p_match_id: string;
          p_expected_version: number;
          p_state: Record<string, unknown>;
        };
        Returns: Record<string, unknown>;
      };
      get_match: {
        Args: {
          p_user_id: string;
          p_match_id: string;
        };
        Returns: Record<string, unknown>;
      };
      get_active_match_for_lobby: {
        Args: {
          p_user_id: string;
          p_lobby_id: string;
        };
        Returns: Record<string, unknown> | null;
      };
      pick_questions: {
        Args: {
          p_mode: string;
          p_limit: number;
        };
        Returns: Record<string, unknown>[];
      };
      load_match_internal: {
        Args: {
          p_match_id: string;
        };
        Returns: Record<string, unknown>;
      };
      publish_match_live_stream: {
        Args: {
          p_match_id: string;
          p_question_index: number;
          p_phase: string;
          p_match_version: number;
          p_visible_prompt: string;
          p_visible_crests: string[];
          p_stream_complete: boolean;
          p_revealed: number;
        };
        Returns: undefined;
      };
      get_player_stats: {
        Args: {
          p_user_id: string;
        };
        Returns: Record<string, unknown>;
      };
      apply_finished_match_stats: {
        Args: {
          p_match_id: string;
          p_forfeit_user_id?: string | null;
        };
        Returns: undefined;
      };
      enqueue_matchmaking: {
        Args: {
          p_user_id: string;
          p_display_name: string;
          p_client_id?: string;
        };
        Returns: {
          matched: boolean;
          waiting: boolean;
          lobby: LobbyWithPlayers | null;
        };
      };
      cancel_matchmaking: {
        Args: {
          p_user_id: string;
        };
        Returns: { waiting: boolean };
      };
      get_matchmaking_status: {
        Args: {
          p_user_id: string;
        };
        Returns: {
          matched: boolean;
          waiting: boolean;
          lobby: LobbyWithPlayers | null;
        };
      };
      cast_mode_vote: {
        Args: {
          p_user_id: string;
          p_lobby_id: string;
          p_mode: string;
        };
        Returns: LobbyWithPlayers;
      };
      set_series_modes: {
        Args: {
          p_user_id: string;
          p_lobby_id: string;
          p_modes: string[];
        };
        Returns: LobbyWithPlayers;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
