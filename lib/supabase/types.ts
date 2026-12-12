export type LobbyStatus = "open" | "full" | "in_progress" | "closed";

export type Lobby = {
  id: string;
  code: string;
  host_name: string;
  status: LobbyStatus;
  max_players: number;
  created_at: string;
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
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
