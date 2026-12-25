// Generated from the Supabase schema (mcp generate_typescript_types). Do not edit by hand.
// Regenerate: npx supabase gen types typescript --project-id dhwikpenupvayndseqat > src/lib/supabase/database.types.ts

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      admin_activity_logs: {
        Row: {
          action: string
          admin_user_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity_id: string | null
          entity_type: string
          id: number
        }
        Insert: {
          action: string
          admin_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type: string
          id?: never
        }
        Update: {
          action?: string
          admin_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "admin_activity_logs_admin_user_id_fkey"
            columns: ["admin_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_results: {
        Row: {
          average_rating: number
          event_id: string
          finalized_at: string
          performance_id: string
          position: number
          total_points: number
          vote_count: number
        }
        Insert: {
          average_rating: number
          event_id: string
          finalized_at?: string
          performance_id: string
          position: number
          total_points: number
          vote_count: number
        }
        Update: {
          average_rating?: number
          event_id?: string
          finalized_at?: string
          performance_id?: string
          position?: number
          total_points?: number
          vote_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_results_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_results_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performances"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          auto_approve: boolean
          cover_url: string | null
          created_at: string
          description: string | null
          id: string
          is_public: boolean
          max_performances: number | null
          name: string
          rating_max: number
          rating_min: number
          registration_end: string | null
          registration_start: string | null
          results_finalized_at: string | null
          starts_at: string | null
          status: Database["public"]["Enums"]["event_status"]
          updated_at: string
          voting_open: boolean
        }
        Insert: {
          auto_approve?: boolean
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_public?: boolean
          max_performances?: number | null
          name: string
          rating_max?: number
          rating_min?: number
          registration_end?: string | null
          registration_start?: string | null
          results_finalized_at?: string | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["event_status"]
          updated_at?: string
          voting_open?: boolean
        }
        Update: {
          auto_approve?: boolean
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_public?: boolean
          max_performances?: number | null
          name?: string
          rating_max?: number
          rating_min?: number
          registration_end?: string | null
          registration_start?: string | null
          results_finalized_at?: string | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["event_status"]
          updated_at?: string
          voting_open?: boolean
        }
        Relationships: []
      }
      lyrics: {
        Row: {
          id: string
          performance_id: string
          source_type: string
          lyrics_status: Database["public"]["Enums"]["lyrics_status"]
          synchronization_level: string
          offset_ms: number
          updated_by: string | null
          external_id: string | null
          source_title: string | null
          source_duration_ms: number | null
          rate: number
          created_at: string
          updated_at: string
        }
        Insert: { performance_id: string; [key: string]: unknown }
        Update: { [key: string]: unknown }
        Relationships: [
          {
            foreignKeyName: "lyrics_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: true
            referencedRelation: "performances"
            referencedColumns: ["id"]
          },
        ]
      }
      lyrics_lines: {
        Row: {
          id: string
          lyrics_id: string
          line_text: string
          start_time_ms: number | null
          end_time_ms: number | null
          display_order: number
        }
        Insert: { lyrics_id: string; line_text: string; display_order: number; [key: string]: unknown }
        Update: { [key: string]: unknown }
        Relationships: [
          {
            foreignKeyName: "lyrics_lines_lyrics_id_fkey"
            columns: ["lyrics_id"]
            isOneToOne: false
            referencedRelation: "lyrics"
            referencedColumns: ["id"]
          },
        ]
      }
      lyrics_words: {
        Row: {
          id: string
          line_id: string
          word_text: string
          start_time_ms: number
          end_time_ms: number | null
          display_order: number
        }
        Insert: { line_id: string; word_text: string; start_time_ms: number; display_order: number; [key: string]: unknown }
        Update: { [key: string]: unknown }
        Relationships: [
          {
            foreignKeyName: "lyrics_words_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lyrics_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      leaderboard_positions: {
        Row: {
          event_id: string
          performance_id: string
          position: number
          updated_at: string
        }
        Insert: {
          event_id: string
          performance_id: string
          position: number
          updated_at?: string
        }
        Update: {
          event_id?: string
          performance_id?: string
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leaderboard_positions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leaderboard_positions_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: true
            referencedRelation: "performances"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_participants: {
        Row: {
          created_at: string
          display_name: string
          id: string
          performance_id: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          performance_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          performance_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_participants_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_scores: {
        Row: {
          average_rating: number
          event_id: string
          performance_id: string
          total_points: number
          updated_at: string
          vote_count: number
        }
        Insert: {
          average_rating?: number
          event_id: string
          performance_id: string
          total_points?: number
          updated_at?: string
          vote_count?: number
        }
        Update: {
          average_rating?: number
          event_id?: string
          performance_id?: string
          total_points?: number
          updated_at?: string
          vote_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "performance_scores_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_scores_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: true
            referencedRelation: "performances"
            referencedColumns: ["id"]
          },
        ]
      }
      performances: {
        Row: {
          additional_notes: string | null
          application_status: Database["public"]["Enums"]["application_status"]
          artist: string
          created_at: string
          event_id: string
          id: string
          lyrics_status: Database["public"]["Enums"]["lyrics_status"]
          owner_display_name: string
          owner_user_id: string | null
          performance_type: Database["public"]["Enums"]["performance_type"]
          queue_position: number
          queue_status: Database["public"]["Enums"]["queue_status"]
          song_title: string
          source_platform: string
          track_url: string
          updated_at: string
          video_has_lyrics: boolean
          original_url: string | null
        }
        Insert: {
          video_has_lyrics?: boolean
          original_url?: string | null
          additional_notes?: string | null
          application_status?: Database["public"]["Enums"]["application_status"]
          artist: string
          created_at?: string
          event_id: string
          id?: string
          lyrics_status?: Database["public"]["Enums"]["lyrics_status"]
          owner_display_name: string
          owner_user_id?: string | null
          performance_type?: Database["public"]["Enums"]["performance_type"]
          queue_position?: number
          queue_status?: Database["public"]["Enums"]["queue_status"]
          song_title: string
          source_platform?: string
          track_url: string
          updated_at?: string
        }
        Update: {
          additional_notes?: string | null
          application_status?: Database["public"]["Enums"]["application_status"]
          artist?: string
          created_at?: string
          event_id?: string
          id?: string
          lyrics_status?: Database["public"]["Enums"]["lyrics_status"]
          owner_display_name?: string
          owner_user_id?: string | null
          performance_type?: Database["public"]["Enums"]["performance_type"]
          queue_position?: number
          queue_status?: Database["public"]["Enums"]["queue_status"]
          song_title?: string
          source_platform?: string
          track_url?: string
          updated_at?: string
          video_has_lyrics?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "performances_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performances_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_contacts: {
        Row: {
          contact_information: string | null
          is_public: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          contact_information?: string | null
          is_public?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          contact_information?: string | null
          is_public?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_contacts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          deletion_requested_at: string | null
          discord_nickname: string | null
          display_name: string
          id: string
          locale: string
          role: Database["public"]["Enums"]["user_role"]
          status: Database["public"]["Enums"]["account_status"]
          twitch_nickname: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          deletion_requested_at?: string | null
          discord_nickname?: string | null
          display_name: string
          id: string
          locale?: string
          role?: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["account_status"]
          twitch_nickname?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          deletion_requested_at?: string | null
          discord_nickname?: string | null
          display_name?: string
          id?: string
          locale?: string
          role?: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["account_status"]
          twitch_nickname?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      votes: {
        Row: {
          created_at: string
          id: string
          performance_id: string
          rating: number
          updated_at: string
          voter_user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          performance_id: string
          rating: number
          updated_at?: string
          voter_user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          performance_id?: string
          rating?: number
          updated_at?: string
          voter_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "votes_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "votes_voter_user_id_fkey"
            columns: ["voter_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_set_user_role: {
        Args: { p_role: Database["public"]["Enums"]["user_role"]; p_user_id: string }
        Returns: undefined
      }
      admin_set_user_status: {
        Args: { p_status: Database["public"]["Enums"]["account_status"]; p_user_id: string }
        Returns: undefined
      }
      cancel_account_deletion: { Args: Record<PropertyKey, never>; Returns: undefined }
      current_user_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      request_account_deletion: { Args: Record<PropertyKey, never>; Returns: undefined }
      save_application: {
        Args: {
          p_additional_notes: string | null
          p_artist: string
          p_event_id: string
          p_participants?: Json
          p_performance_id: string | null
          p_performance_type: Database["public"]["Enums"]["performance_type"]
          p_song_title: string
          p_source_platform: string
          p_track_url: string
        }
        Returns: string
      }
      save_my_application: {
        Args: {
          p_event_id: string
          p_performance_type: Database["public"]["Enums"]["performance_type"]
          p_song_title: string
          p_artist: string
          p_track_url: string
          p_source_platform: string
          p_additional_notes: string | null
          p_participants?: Json
        }
        Returns: string
      }
      set_queue_status: {
        Args: { p_performance_id: string; p_status: Database["public"]["Enums"]["queue_status"] }
        Returns: undefined
      }
      advance_queue: { Args: { p_event_id: string }; Returns: undefined }
      performance_notes: {
        Args: { p_ids: string[] }
        Returns: { performance_id: string; notes: string | null }[]
      }
      reorder_queue: { Args: { p_event_id: string; p_ids: string[] }; Returns: undefined }
      admin_remove_performance: { Args: { p_performance_id: string }; Returns: undefined }
      admin_delete_user: { Args: { p_user_id: string }; Returns: undefined }
      admin_save_performance: {
        Args: {
          p_id: string | null
          p_event_id: string
          p_owner_user_id: string | null
          p_owner_display_name: string | null
          p_performance_type: Database["public"]["Enums"]["performance_type"]
          p_song_title: string
          p_artist: string
          p_track_url: string
          p_source_platform: string
          p_additional_notes: string | null
          p_application_status: Database["public"]["Enums"]["application_status"]
          p_participants?: Json
        }
        Returns: string
      }
      save_lyrics: {
        Args: {
          p_performance_id: string
          p_lines: Json
          p_offset_ms?: number
          p_status?: Database["public"]["Enums"]["lyrics_status"]
          p_source_type?: string
        }
        Returns: undefined
      }
      delete_lyrics: { Args: { p_performance_id: string }; Returns: undefined }
      set_lyrics_offset: { Args: { p_performance_id: string; p_offset_ms: number }; Returns: undefined }
      set_video_has_lyrics: { Args: { p_performance_id: string; p_value: boolean }; Returns: undefined }
      set_lyrics_source: {
        Args: {
          p_performance_id: string
          p_source_type: string
          p_external_id: string
          p_source_title: string
          p_source_duration_ms?: number | null
        }
        Returns: undefined
      }
      set_lyrics_timing: {
        Args: { p_performance_id: string; p_offset_ms: number; p_rate: number }
        Returns: undefined
      }
      set_original_url: { Args: { p_performance_id: string; p_url: string | null }; Returns: undefined }
      set_track_url: {
        Args: { p_performance_id: string; p_track_url: string; p_source_platform: string }
        Returns: undefined
      }
      cast_vote: { Args: { p_performance_id: string; p_rating: number }; Returns: undefined }
      set_voting_open: { Args: { p_event_id: string; p_open: boolean }; Returns: undefined }
      admin_delete_vote: { Args: { p_vote_id: string }; Returns: undefined }
      reset_votes: { Args: { p_event_id: string }; Returns: number }
      finalize_results: { Args: { p_event_id: string }; Returns: undefined }
      unfinalize_results: { Args: { p_event_id: string }; Returns: undefined }
    }
    Enums: {
      account_status: "active" | "disabled"
      application_status: "pending" | "approved" | "rejected" | "cancelled"
      event_status: "draft" | "registration_open" | "registration_closed" | "live" | "completed"
      lyrics_status: "not_available" | "pending" | "draft" | "ready" | "verified"
      performance_type: "solo" | "duet" | "group"
      queue_status: "waiting" | "next" | "performing" | "completed" | "skipped"
      user_role: "user" | "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
