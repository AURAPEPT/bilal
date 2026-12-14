/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/database.types.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
// Types de la base Entre-Deux, au format `supabase gen types typescript`.
//
// Écrit à partir des migrations de supabase/migrations (aucune base n'était
// disponible pour la CLI) et vérifié contre le catalogue Postgres obtenu en les
// appliquant. Régénérable à l'identique (au formatage près) avec :
//   npx supabase gen types typescript --linked > src/lib/database.types.ts
// Différences volontaires avec la CLI : le `| null` des retours de are_friends,
// is_blocked_between, is_community_member, is_conversation_member et
// my_community_role, qui renvoient NULL quand la question ne concerne pas
// l'utilisateur courant (ou qu'il n'est pas membre actif) ; et celui des colonnes
// my_blocked_members.avatar_path, claim_inactive_accounts_to_warn.email et
// average_monthly_active_members.{first_month,last_month,average_active_members}.
//
// moderation_terms (migration 8) n'est lisible que par le service_role ; les colonnes
// normalized, is_prefix et pattern sont calculées par un trigger (seul term est requis).
//
// Attention : reports et moderation_actions ont des colonnes non lisibles par les
// membres (reports.resolved_by, moderation_actions.moderator_id et legal_hold) —
// y sélectionner des colonnes explicites, jamais select("*"). Le gel d'une
// décision se lit avec la RPC moderation_action_holds (modérateurs).

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        Insert: {
          blocked_id: string
          blocker_id?: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          post_id: string
        }
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          id?: string
          post_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      communities: {
        Row: {
          avatar_path: string | null
          created_at: string
          description: string
          id: string
          member_count: number
          name: string
          owner_id: string | null
          slug: string
          visibility: Database["public"]["Enums"]["community_visibility"]
        }
        Insert: {
          avatar_path?: string | null
          created_at?: string
          description?: string
          id?: string
          member_count?: number
          name: string
          owner_id?: string | null
          slug: string
          visibility?: Database["public"]["Enums"]["community_visibility"]
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          description?: string
          id?: string
          member_count?: number
          name?: string
          owner_id?: string | null
          slug?: string
          visibility?: Database["public"]["Enums"]["community_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "communities_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_members: {
        Row: {
          community_id: string
          created_at: string
          role: Database["public"]["Enums"]["community_role"]
          status: Database["public"]["Enums"]["membership_status"]
          user_id: string
        }
        Insert: {
          community_id: string
          created_at?: string
          role?: Database["public"]["Enums"]["community_role"]
          status?: Database["public"]["Enums"]["membership_status"]
          user_id: string
        }
        Update: {
          community_id?: string
          created_at?: string
          role?: Database["public"]["Enums"]["community_role"]
          status?: Database["public"]["Enums"]["membership_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_members: {
        Row: {
          conversation_id: string
          created_at: string
          last_read_at: string | null
          role: Database["public"]["Enums"]["conversation_role"]
          user_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          last_read_at?: string | null
          role?: Database["public"]["Enums"]["conversation_role"]
          user_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          last_read_at?: string | null
          role?: Database["public"]["Enums"]["conversation_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string | null
          dm_key: string | null
          id: string
          is_group: boolean
          last_message_at: string | null
          title: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dm_key?: string | null
          id?: string
          is_group?: boolean
          last_message_at?: string | null
          title?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dm_key?: string | null
          id?: string
          is_group?: boolean
          last_message_at?: string | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      friendships: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          responded_at: string | null
          status: Database["public"]["Enums"]["friendship_status"]
        }
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          requester_id?: string
          responded_at?: string | null
          status?: Database["public"]["Enums"]["friendship_status"]
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          responded_at?: string | null
          status?: Database["public"]["Enums"]["friendship_status"]
        }
        Relationships: [
          {
            foreignKeyName: "friendships_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_offers: {
        Row: {
          author_id: string
          city: string
          company: string
          contact: string | null
          contract: Database["public"]["Enums"]["contract_type"]
          created_at: string
          description: string
          expires_at: string
          id: string
          interest_count: number
          salary: string | null
          title: string
          url: string | null
        }
        Insert: {
          author_id?: string
          city: string
          company: string
          contact?: string | null
          contract: Database["public"]["Enums"]["contract_type"]
          created_at?: string
          description: string
          expires_at?: string
          id?: string
          interest_count?: number
          salary?: string | null
          title: string
          url?: string | null
        }
        Update: {
          author_id?: string
          city?: string
          company?: string
          contact?: string | null
          contract?: Database["public"]["Enums"]["contract_type"]
          created_at?: string
          description?: string
          expires_at?: string
          id?: string
          interest_count?: number
          salary?: string | null
          title?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_offers_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          media_kind: Database["public"]["Enums"]["media_kind"] | null
          media_path: string | null
          sender_id: string
        }
        Insert: {
          body?: string
          conversation_id: string
          created_at?: string
          id?: string
          media_kind?: Database["public"]["Enums"]["media_kind"] | null
          media_path?: string | null
          sender_id?: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          media_kind?: Database["public"]["Enums"]["media_kind"] | null
          media_path?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_actions: {
        Row: {
          action: Database["public"]["Enums"]["moderation_action_type"]
          automated: boolean
          content_snapshot: Json | null
          created_at: string
          ground_reference: string
          ground_type: Database["public"]["Enums"]["moderation_ground_type"]
          id: string
          legal_hold: boolean
          moderator_id: string | null
          reason_category: Database["public"]["Enums"]["report_reason"]
          report_id: string | null
          statement: string
          suspended_until: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["report_target"]
          target_user_id: string | null
        }
        Insert: {
          action: Database["public"]["Enums"]["moderation_action_type"]
          automated?: boolean
          content_snapshot?: Json | null
          created_at?: string
          ground_reference: string
          ground_type: Database["public"]["Enums"]["moderation_ground_type"]
          id?: string
          legal_hold?: boolean
          moderator_id?: string | null
          reason_category: Database["public"]["Enums"]["report_reason"]
          report_id?: string | null
          statement: string
          suspended_until?: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["report_target"]
          target_user_id?: string | null
        }
        Update: {
          action?: Database["public"]["Enums"]["moderation_action_type"]
          automated?: boolean
          content_snapshot?: Json | null
          created_at?: string
          ground_reference?: string
          ground_type?: Database["public"]["Enums"]["moderation_ground_type"]
          id?: string
          legal_hold?: boolean
          moderator_id?: string | null
          reason_category?: Database["public"]["Enums"]["report_reason"]
          report_id?: string | null
          statement?: string
          suspended_until?: string | null
          target_id?: string
          target_type?: Database["public"]["Enums"]["report_target"]
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "moderation_actions_moderator_id_fkey"
            columns: ["moderator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_actions_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_actions_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_evidence: {
        Row: {
          content: Json
          created_at: string
          id: string
          legal_hold: boolean
          moderation_action_id: string | null
          removal_order_reference: string | null
          retain_until: string
          storage_paths: string[]
        }
        Insert: {
          content?: Json
          created_at?: string
          id?: string
          legal_hold?: boolean
          moderation_action_id?: string | null
          removal_order_reference?: string | null
          retain_until?: string
          storage_paths?: string[]
        }
        Update: {
          content?: Json
          created_at?: string
          id?: string
          legal_hold?: boolean
          moderation_action_id?: string | null
          removal_order_reference?: string | null
          retain_until?: string
          storage_paths?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "moderation_evidence_moderation_action_id_fkey"
            columns: ["moderation_action_id"]
            isOneToOne: false
            referencedRelation: "moderation_actions"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_terms: {
        Row: {
          created_at: string
          id: string
          is_prefix: boolean
          normalized: string
          note: string | null
          pattern: string
          term: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_prefix?: boolean
          normalized?: string
          note?: string | null
          pattern?: string
          term: string
        }
        Update: {
          created_at?: string
          id?: string
          is_prefix?: boolean
          normalized?: string
          note?: string | null
          pattern?: string
          term?: string
        }
        Relationships: []
      }
      moderators: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "moderators_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          created_at: string
          entity_id: string | null
          id: string
          read_at: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          id?: string
          read_at?: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          id?: string
          read_at?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      offer_interests: {
        Row: {
          created_at: string
          offer_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          offer_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          offer_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "offer_interests_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "job_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_interests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_likes: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          post_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_media: {
        Row: {
          created_at: string
          height: number | null
          id: string
          kind: Database["public"]["Enums"]["media_kind"]
          owner_id: string
          path: string
          position: number
          post_id: string
          width: number | null
        }
        Insert: {
          created_at?: string
          height?: number | null
          id?: string
          kind: Database["public"]["Enums"]["media_kind"]
          owner_id?: string
          path: string
          position?: number
          post_id: string
          width?: number | null
        }
        Update: {
          created_at?: string
          height?: number | null
          id?: string
          kind?: Database["public"]["Enums"]["media_kind"]
          owner_id?: string
          path?: string
          position?: number
          post_id?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "post_media_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_media_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_participants: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          post_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_participants_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          author_id: string
          body: string
          category: Database["public"]["Enums"]["post_category"]
          comment_count: number
          community_id: string | null
          created_at: string
          edited_at: string | null
          id: string
          like_count: number
          participant_count: number
          visibility: Database["public"]["Enums"]["post_visibility"]
        }
        Insert: {
          author_id?: string
          body?: string
          category: Database["public"]["Enums"]["post_category"]
          comment_count?: number
          community_id?: string | null
          created_at?: string
          edited_at?: string | null
          id?: string
          like_count?: number
          participant_count?: number
          visibility?: Database["public"]["Enums"]["post_visibility"]
        }
        Update: {
          author_id?: string
          body?: string
          category?: Database["public"]["Enums"]["post_category"]
          comment_count?: number
          community_id?: string | null
          created_at?: string
          edited_at?: string | null
          id?: string
          like_count?: number
          participant_count?: number
          visibility?: Database["public"]["Enums"]["post_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          age_attested_at: string | null
          avatar_path: string | null
          bio: string | null
          city: string | null
          created_at: string
          display_name: string
          help_topics: string[]
          id: string
          job_search: string | null
          onboarded_at: string | null
          status: Database["public"]["Enums"]["profile_status"]
          suspended_until: string | null
          terms_accepted_at: string | null
          updated_at: string
          username: string
        }
        Insert: {
          age_attested_at?: string | null
          avatar_path?: string | null
          bio?: string | null
          city?: string | null
          created_at?: string
          display_name: string
          help_topics?: string[]
          id: string
          job_search?: string | null
          onboarded_at?: string | null
          status?: Database["public"]["Enums"]["profile_status"]
          suspended_until?: string | null
          terms_accepted_at?: string | null
          updated_at?: string
          username: string
        }
        Update: {
          age_attested_at?: string | null
          avatar_path?: string | null
          bio?: string | null
          city?: string | null
          created_at?: string
          display_name?: string
          help_topics?: string[]
          id?: string
          job_search?: string | null
          onboarded_at?: string | null
          status?: Database["public"]["Enums"]["profile_status"]
          suspended_until?: string | null
          terms_accepted_at?: string | null
          updated_at?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      public_notices: {
        Row: {
          acknowledged_at: string | null
          authorities_note: string | null
          authorities_notified_at: string | null
          created_at: string
          decision_note: string | null
          decision_notified_at: string | null
          details: string
          form_nonce: string | null
          good_faith: boolean
          id: string
          legal_hold: boolean
          reason: Database["public"]["Enums"]["notice_reason"]
          reporter_email: string | null
          reporter_name: string | null
          requester_hash: string | null
          resolved_at: string | null
          status: Database["public"]["Enums"]["report_status"]
          target_url: string
        }
        Insert: {
          acknowledged_at?: string | null
          authorities_note?: string | null
          authorities_notified_at?: string | null
          created_at?: string
          decision_note?: string | null
          decision_notified_at?: string | null
          details: string
          form_nonce?: string | null
          good_faith: boolean
          id?: string
          legal_hold?: boolean
          reason: Database["public"]["Enums"]["notice_reason"]
          reporter_email?: string | null
          reporter_name?: string | null
          requester_hash?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_url: string
        }
        Update: {
          acknowledged_at?: string | null
          authorities_note?: string | null
          authorities_notified_at?: string | null
          created_at?: string
          decision_note?: string | null
          decision_notified_at?: string | null
          details?: string
          form_nonce?: string | null
          good_faith?: boolean
          id?: string
          legal_hold?: boolean
          reason?: Database["public"]["Enums"]["notice_reason"]
          reporter_email?: string | null
          reporter_name?: string | null
          requester_hash?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_url?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          authorities_note: string | null
          authorities_notified_at: string | null
          content_snapshot: Json
          created_at: string
          details: string | null
          id: string
          legal_hold: boolean
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_id: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["report_status"]
          target_id: string
          target_type: Database["public"]["Enums"]["report_target"]
          target_user_id: string | null
        }
        Insert: {
          authorities_note?: string | null
          authorities_notified_at?: string | null
          content_snapshot?: Json
          created_at?: string
          details?: string | null
          id?: string
          legal_hold?: boolean
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_id: string
          target_type: Database["public"]["Enums"]["report_target"]
          target_user_id?: string | null
        }
        Update: {
          authorities_note?: string | null
          authorities_notified_at?: string | null
          content_snapshot?: Json
          created_at?: string
          details?: string | null
          id?: string
          legal_hold?: boolean
          reason?: Database["public"]["Enums"]["report_reason"]
          reporter_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_id?: string
          target_type?: Database["public"]["Enums"]["report_target"]
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_target_user_id_fkey"
            columns: ["target_user_id"]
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
      add_group_chat_members: {
        Args: { conversation: string; member_ids: string[] }
        Returns: undefined
      }
      are_friends: { Args: { a: string; b: string }; Returns: boolean | null }
      average_monthly_active_members: {
        Args: never
        Returns: {
          average_active_members: number | null
          first_month: string | null
          last_month: string | null
          months_counted: number
        }[]
      }
      begin_media_verification: {
        Args: { p_bucket: string; p_names: string[]; p_owner: string }
        Returns: {
          object_id: string
          object_name: string
          object_version: string | null
        }[]
      }
      block_user: { Args: { target: string }; Returns: undefined }
      can_read_message_media: {
        Args: { object_name: string }
        Returns: boolean
      }
      can_read_post_media: { Args: { object_name: string }; Returns: boolean }
      can_send_message: { Args: { conversation_id: string }; Returns: boolean }
      can_view_post: { Args: { post_id: string }; Returns: boolean }
      can_view_post_row: {
        Args: {
          p_author: string
          p_community: string
          p_visibility: Database["public"]["Enums"]["post_visibility"]
        }
        Returns: boolean
      }
      claim_inactive_accounts_to_warn: {
        Args: { p_limit?: number }
        Returns: {
          deletion_planned_on: string
          email: string | null
          user_id: string
        }[]
      }
      create_community: {
        Args: {
          description?: string
          name: string
          slug: string
          visibility?: Database["public"]["Enums"]["community_visibility"]
        }
        Returns: string
      }
      create_group_chat: {
        Args: { member_ids: string[]; title: string }
        Returns: string
      }
      current_user_onboarded: { Args: never; Returns: boolean }
      current_user_suspended: { Args: never; Returns: boolean }
      export_my_data: { Args: never; Returns: Json }
      feed_page: {
        Args: {
          before?: string
          before_id?: string
          category?: Database["public"]["Enums"]["post_category"]
          max?: number
          only_friends?: boolean
        }
        Returns: {
          author_id: string
          body: string
          category: Database["public"]["Enums"]["post_category"]
          comment_count: number
          community_id: string | null
          created_at: string
          edited_at: string | null
          id: string
          like_count: number
          participant_count: number
          visibility: Database["public"]["Enums"]["post_visibility"]
        }[]
        SetofOptions: {
          from: "*"
          to: "posts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_or_create_dm: { Args: { other_user: string }; Returns: string }
      inactive_accounts_to_delete: {
        Args: { p_limit?: number }
        Returns: {
          user_id: string
        }[]
      }
      is_active_user: { Args: never; Returns: boolean }
      is_blocked_between: {
        Args: { a: string; b: string }
        Returns: boolean | null
      }
      is_community_member: {
        Args: { cid: string; uid: string }
        Returns: boolean | null
      }
      is_conversation_member: {
        Args: { cid: string; uid: string }
        Returns: boolean | null
      }
      is_moderator: { Args: never; Returns: boolean }
      is_own_media_evidence: { Args: { object_name: string }; Returns: boolean }
      join_community: {
        Args: { cid: string }
        Returns: Database["public"]["Enums"]["membership_status"]
      }
      leave_conversation: { Args: { conversation: string }; Returns: undefined }
      list_orphan_media: {
        Args: { p_limit?: number; p_older_than?: unknown; p_owner?: string }
        Returns: {
          bucket_id: string
          name: string
        }[]
      }
      mark_conversation_read: {
        Args: { conversation: string }
        Returns: undefined
      }
      mark_inactivity_warned: {
        Args: { p_user_ids: string[] }
        Returns: number
      }
      moderation_action_holds: {
        Args: { action_ids: string[] }
        Returns: {
          id: string
          legal_hold: boolean
        }[]
      }
      my_blocked_members: {
        Args: never
        Returns: {
          avatar_path: string | null
          blocked_id: string
          created_at: string
          display_name: string
          username: string
        }[]
      }
      my_community_role: {
        Args: { cid: string }
        Returns: Database["public"]["Enums"]["community_role"] | null
      }
      my_profile: {
        Args: never
        Returns: {
          age_attested_at: string | null
          avatar_path: string | null
          bio: string | null
          city: string | null
          created_at: string
          display_name: string
          help_topics: string[]
          id: string
          job_search: string | null
          onboarded_at: string | null
          status: Database["public"]["Enums"]["profile_status"]
          suspended_until: string | null
          terms_accepted_at: string | null
          updated_at: string
          username: string
        }[]
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      purge_notice_rate_events: { Args: never; Returns: number }
      purge_verified_media: { Args: never; Returns: number }
      record_member_activity: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      register_verified_media: {
        Args: { p_bucket: string; p_items: Json; p_owner: string }
        Returns: number
      }
      respond_friend_request: {
        Args: { accept: boolean; request: string }
        Returns: undefined
      }
      run_retention: { Args: never; Returns: Json }
      unblock_user: { Args: { target: string }; Returns: undefined }
      username_available: { Args: { name: string }; Returns: boolean }
    }
    Enums: {
      community_role: "owner" | "admin" | "member"
      community_visibility: "public" | "private"
      contract_type: "interim" | "cdd" | "cdi" | "alternance" | "saisonnier"
      conversation_role: "admin" | "member"
      friendship_status: "pending" | "accepted"
      media_kind: "image" | "video"
      membership_status: "active" | "pending"
      moderation_action_type:
        | "content_removed"
        | "account_suspended"
        | "warning"
        | "report_dismissed"
        | "suspension_lifted"
      moderation_ground_type: "illegal" | "terms"
      notice_reason:
        | "terrorisme"
        | "abus_sexuel_mineur"
        | "haine"
        | "harcelement"
        | "arnaque"
        | "vie_privee"
        | "usurpation"
        | "produits_illicites"
        | "droit_auteur"
        | "moins_de_15_ans"
        | "autre"
      notification_type:
        | "friend_request"
        | "friend_accepted"
        | "post_like"
        | "post_comment"
        | "offer_interest"
        | "community_request"
        | "community_approved"
        | "conversation_added"
        | "moderation"
        | "report_resolved"
      post_category: "tip" | "discut" | "sortie" | "moral"
      post_visibility: "public" | "friends"
      profile_status: "en_recherche" | "en_formation" | "en_poste" | "autre"
      report_reason:
        | "spam"
        | "arnaque"
        | "harcelement"
        | "haine"
        | "contenu_choquant"
        | "moins_de_15_ans"
        | "terrorisme"
        | "abus_sexuel_mineur"
        | "vie_privee"
        | "usurpation"
        | "autre"
      report_status: "open" | "actioned" | "dismissed"
      report_target:
        | "post"
        | "comment"
        | "message"
        | "profile"
        | "offer"
        | "community"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      community_role: ["owner", "admin", "member"],
      community_visibility: ["public", "private"],
      contract_type: ["interim", "cdd", "cdi", "alternance", "saisonnier"],
      conversation_role: ["admin", "member"],
      friendship_status: ["pending", "accepted"],
      media_kind: ["image", "video"],
      membership_status: ["active", "pending"],
      moderation_action_type: [
        "content_removed",
        "account_suspended",
        "warning",
        "report_dismissed",
        "suspension_lifted",
      ],
      moderation_ground_type: ["illegal", "terms"],
      notice_reason: [
        "terrorisme",
        "abus_sexuel_mineur",
        "haine",
        "harcelement",
        "arnaque",
        "vie_privee",
        "usurpation",
        "produits_illicites",
        "droit_auteur",
        "moins_de_15_ans",
        "autre",
      ],
      notification_type: [
        "friend_request",
        "friend_accepted",
        "post_like",
        "post_comment",
        "offer_interest",
        "community_request",
        "community_approved",
        "conversation_added",
        "moderation",
        "report_resolved",
      ],
      post_category: ["tip", "discut", "sortie", "moral"],
      post_visibility: ["public", "friends"],
      profile_status: ["en_recherche", "en_formation", "en_poste", "autre"],
      report_reason: [
        "spam",
        "arnaque",
        "harcelement",
        "haine",
        "contenu_choquant",
        "moins_de_15_ans",
        "terrorisme",
        "abus_sexuel_mineur",
        "vie_privee",
        "usurpation",
        "autre",
      ],
      report_status: ["open", "actioned", "dismissed"],
      report_target: [
        "post",
        "comment",
        "message",
        "profile",
        "offer",
        "community",
      ],
    },
  },
} as const
