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
};

export type LobbyWithPlayers = Lobby & {
  players: LobbyPlayer[];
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
        };
        Update: {
          id?: string;
          lobby_id?: string;
          display_name?: string;
          is_host?: boolean;
          joined_at?: string;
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
          p_display_name: string;
          p_max_players?: number;
        };
        Returns: LobbyWithPlayers;
      };
      join_lobby_by_code: {
        Args: {
          p_code: string;
          p_display_name: string;
        };
        Returns: LobbyWithPlayers;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
