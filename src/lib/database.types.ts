export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      member_photos: {
        Row: {
          member_id: string
          photo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          member_id: string
          photo: string
          updated_at?: string
        }
        Update: {
          member_id?: string
          photo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'member_photos_member_id_fkey'
            columns: ['member_id']
            isOneToOne: true
            referencedRelation: 'members'
            referencedColumns: ['id']
          },
        ]
      }
      members: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          email: string | null
          group_id: string
          id: string
          is_admin: boolean
          is_observer: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name: string
          email?: string | null
          group_id?: string
          id?: string
          is_admin?: boolean
          is_observer?: boolean
          user_id?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          email?: string | null
          group_id?: string
          id?: string
          is_admin?: boolean
          is_observer?: boolean
          user_id?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          member_id: string
          p256dh: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          member_id: string
          p256dh: string
          user_agent?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          member_id?: string
          p256dh?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'push_subscriptions_member_id_fkey'
            columns: ['member_id']
            isOneToOne: false
            referencedRelation: 'members'
            referencedColumns: ['id']
          },
        ]
      }
      question_pairs: {
        Row: {
          group_id: string
          id: string
          member_a: string
          member_b: string
          question_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          member_a: string
          member_b: string
          question_id: string
        }
        Update: {
          group_id?: string
          id?: string
          member_a?: string
          member_b?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'question_pairs_member_a_fkey'
            columns: ['group_id', 'member_a']
            isOneToOne: false
            referencedRelation: 'members'
            referencedColumns: ['group_id', 'id']
          },
          {
            foreignKeyName: 'question_pairs_member_b_fkey'
            columns: ['group_id', 'member_b']
            isOneToOne: false
            referencedRelation: 'members'
            referencedColumns: ['group_id', 'id']
          },
          {
            foreignKeyName: 'question_pairs_question_fkey'
            columns: ['group_id', 'question_id']
            isOneToOne: false
            referencedRelation: 'questions'
            referencedColumns: ['group_id', 'id']
          },
        ]
      }
      questions: {
        Row: {
          author_id: string | null
          created_at: string
          fallback_id: string | null
          group_id: string
          id: string
          is_fallback: boolean
          kind: Database['public']['Enums']['question_kind']
          scheduled_date: string
          text: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string
          fallback_id?: string | null
          group_id: string
          id?: string
          is_fallback?: boolean
          kind?: Database['public']['Enums']['question_kind']
          scheduled_date: string
          text: string
        }
        Update: {
          author_id?: string | null
          created_at?: string
          fallback_id?: string | null
          group_id?: string
          id?: string
          is_fallback?: boolean
          kind?: Database['public']['Enums']['question_kind']
          scheduled_date?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: 'questions_author_fkey'
            columns: ['group_id', 'author_id']
            isOneToOne: false
            referencedRelation: 'members'
            referencedColumns: ['group_id', 'id']
          },
        ]
      }
      votes: {
        Row: {
          created_at: string
          group_id: string
          id: string
          pair_id: string | null
          question_id: string
          target_a: string | null
          target_b: string | null
          voter_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          pair_id?: string | null
          question_id: string
          target_a?: string | null
          target_b?: string | null
          voter_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          pair_id?: string | null
          question_id?: string
          target_a?: string | null
          target_b?: string | null
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'votes_pair_fkey'
            columns: ['group_id', 'pair_id']
            isOneToOne: false
            referencedRelation: 'question_pairs'
            referencedColumns: ['group_id', 'id']
          },
          {
            foreignKeyName: 'votes_question_fkey'
            columns: ['group_id', 'question_id']
            isOneToOne: false
            referencedRelation: 'questions'
            referencedColumns: ['group_id', 'id']
          },
          {
            foreignKeyName: 'votes_target_a_fkey'
            columns: ['group_id', 'target_a']
            isOneToOne: false
            referencedRelation: 'members'
            referencedColumns: ['group_id', 'id']
          },
          {
            foreignKeyName: 'votes_target_b_fkey'
            columns: ['group_id', 'target_b']
            isOneToOne: false
            referencedRelation: 'members'
            referencedColumns: ['group_id', 'id']
          },
          {
            foreignKeyName: 'votes_voter_fkey'
            columns: ['group_id', 'voter_id']
            isOneToOne: false
            referencedRelation: 'members'
            referencedColumns: ['group_id', 'id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_add_fallback_questions: {
        Args: { p_kind?: Database['public']['Enums']['question_kind']; p_texts: string[] }
        Returns: number
      }
      admin_calendar: {
        Args: { p_days?: number }
        Returns: {
          author_id: string
          author_name: string
          day: string
          is_fallback: boolean
          kind: Database['public']['Enums']['question_kind']
          planned: boolean
          question_id: string
          text: string
        }[]
      }
      admin_close_invitations: { Args: Record<PropertyKey, never>; Returns: number }
      admin_create_group: { Args: { p_name: string; p_observer?: boolean }; Returns: string }
      admin_delete_fallback: { Args: { p_id: string }; Returns: undefined }
      admin_fallback_bank: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          kind: Database['public']['Enums']['question_kind']
          text: string
        }[]
      }
      admin_open_invitations: { Args: { p_max_members?: number }; Returns: string }
      admin_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          fallback_remaining: number
          fallback_used: number
          invite_code: string
          invite_max_members: number
          last_tick_at: string
          last_tick_status: string
          linked_count: number
          member_count: number
          next_free_day: string
          upcoming_count: number
        }[]
      }
      admin_rename_group: { Args: { p_name: string }; Returns: undefined }
      admin_reroll_fallback: { Args: { p_day: string }; Returns: string }
      admin_update_fallback: { Args: { p_id: string; p_text: string }; Returns: undefined }
      admin_update_question: { Args: { p_id: string; p_text: string }; Returns: undefined }
      cast_vote: {
        Args: {
          p_pair_id?: string
          p_question_id: string
          p_target_a?: string
          p_target_b?: string
        }
        Returns: {
          created_at: string
          group_id: string
          id: string
          pair_id: string | null
          question_id: string
          target_a: string | null
          target_b: string | null
          voter_id: string
        }
        SetofOptions: {
          from: '*'
          to: 'votes'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_question: {
        Args: {
          p_kind: Database['public']['Enums']['question_kind']
          p_pairs?: Json
          p_scheduled_date: string
          p_text: string
        }
        Returns: {
          author_id: string | null
          created_at: string
          fallback_id: string | null
          group_id: string
          id: string
          is_fallback: boolean
          kind: Database['public']['Enums']['question_kind']
          scheduled_date: string
          text: string
        }
        SetofOptions: {
          from: '*'
          to: 'questions'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      current_day: { Args: Record<PropertyKey, never>; Returns: string }
      delete_member_photo: { Args: { p_member_id: string }; Returns: undefined }
      get_history: {
        Args: { p_before?: string; p_limit?: number }
        Returns: Database['public']['CompositeTypes']['question_summary'][]
        SetofOptions: {
          from: '*'
          to: 'question_summary'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_question: {
        Args: { p_date: string }
        Returns: Database['public']['CompositeTypes']['question_summary'][]
        SetofOptions: {
          from: '*'
          to: 'question_summary'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_today_question: {
        Args: Record<PropertyKey, never>
        Returns: Database['public']['CompositeTypes']['question_summary'][]
        SetofOptions: {
          from: '*'
          to: 'question_summary'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      invite_placeholders: {
        Args: { p_code: string }
        Returns: {
          display_name: string
          id: string
        }[]
      }
      join_with_invite: {
        Args: { p_code: string; p_member_id?: string }
        Returns: {
          avatar_url: string | null
          created_at: string
          display_name: string
          email: string | null
          group_id: string
          id: string
          is_admin: boolean
          is_observer: boolean
          user_id: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'members'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      list_member_photos: {
        Args: Record<PropertyKey, never>
        Returns: {
          data_url: string
          member_id: string
          updated_at: string
        }[]
      }
      member_stats: { Args: { p_member_id: string }; Returns: Json }
      my_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          is_active: boolean
          name: string
        }[]
      }
      my_upcoming_questions: {
        Args: Record<PropertyKey, never>
        Returns: {
          author_id: string | null
          created_at: string
          fallback_id: string | null
          group_id: string
          id: string
          is_fallback: boolean
          kind: Database['public']['Enums']['question_kind']
          scheduled_date: string
          text: string
        }[]
        SetofOptions: {
          from: '*'
          to: 'questions'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      reorder_my_questions: { Args: { p_ids: string[] }; Returns: undefined }
      save_push_subscription: {
        Args: { p_auth: string; p_endpoint: string; p_p256dh: string; p_user_agent?: string }
        Returns: undefined
      }
      set_member_photo: { Args: { p_member_id: string; p_photo: string }; Returns: undefined }
      switch_group: { Args: { p_group_id: string }; Returns: undefined }
      taken_dates: { Args: { p_from: string; p_to: string }; Returns: string[] }
    }
    Enums: {
      question_kind: 'single' | 'pair_free' | 'pair_fixed'
    }
    CompositeTypes: {
      question_summary: {
        id: string | null
        text: string | null
        kind: Database['public']['Enums']['question_kind'] | null
        scheduled_date: string | null
        is_fallback: boolean | null
        author_id: string | null
        author_name: string | null
        author_avatar_url: string | null
        has_voted: boolean | null
        voter_count: number | null
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      question_kind: ['single', 'pair_free', 'pair_fixed'],
    },
  },
} as const
