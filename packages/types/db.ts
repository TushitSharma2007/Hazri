
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "advances": {
                  Row: {
                    "amount_paise": number,"created_at": string,"created_by": string | null,"day": string,"employee_id": string,"id": string,"mode": Database["public"]['Enums']["pay_mode"],"note": string | null,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"created_by"?: string | null,"day": string,"employee_id": string,"id"?: string,"mode"?: Database["public"]['Enums']["pay_mode"],"note"?: string | null,"org_id": string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"created_by"?: string | null,"day"?: string,"employee_id"?: string,"id"?: string,"mode"?: Database["public"]['Enums']["pay_mode"],"note"?: string | null,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "advances_employee_id_org_id_fkey"
      columns: ["employee_id","org_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor": string | null,"at": string,"details": NonNullable<Json>,"employee_id": string | null,"id": number,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor"?: string | null,"at"?: string,"details"?: NonNullable<Json>,"employee_id"?: string | null,"id"?: never,"org_id": string
                  }
                  Update: {
                    "action"?: string,"actor"?: string | null,"at"?: string,"details"?: NonNullable<Json>,"employee_id"?: string | null,"id"?: never,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"checkins": {
                  Row: {
                    "accuracy_m": number | null,"corrected": boolean,"created_at": string,"day": string,"device_id": string | null,"distance_m": number | null,"employee_id": string,"id": string,"in_at": string,"late": boolean,"org_id": string,"out_at": string | null,"out_kind": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"corrected"?: boolean,"created_at"?: string,"day": string,"device_id"?: string | null,"distance_m"?: number | null,"employee_id": string,"id"?: string,"in_at": string,"late"?: boolean,"org_id": string,"out_at"?: string | null,"out_kind"?: string | null
                  }
                  Update: {
                    "accuracy_m"?: number | null,"corrected"?: boolean,"created_at"?: string,"day"?: string,"device_id"?: string | null,"distance_m"?: number | null,"employee_id"?: string,"id"?: string,"in_at"?: string,"late"?: boolean,"org_id"?: string,"out_at"?: string | null,"out_kind"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "checkins_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checkins_employee_id_org_id_fkey"
      columns: ["employee_id","org_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"day_status": {
                  Row: {
                    "day": string,"employee_id": string,"half_day": boolean,"id": string,"note": string | null,"org_id": string,"set_by": string,"status": Database["public"]['Enums']["day_kind"],"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"employee_id": string,"half_day"?: boolean,"id"?: string,"note"?: string | null,"org_id": string,"set_by"?: string,"status": Database["public"]['Enums']["day_kind"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "day"?: string,"employee_id"?: string,"half_day"?: boolean,"id"?: string,"note"?: string | null,"org_id"?: string,"set_by"?: string,"status"?: Database["public"]['Enums']["day_kind"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "day_status_employee_id_org_id_fkey"
      columns: ["employee_id","org_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "created_at": string,"employee_id": string,"id": string,"label": string | null,"last_seen_at": string | null,"org_id": string,"revoked_at": string | null,"secret_hash": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"employee_id": string,"id"?: string,"label"?: string | null,"last_seen_at"?: string | null,"org_id": string,"revoked_at"?: string | null,"secret_hash": string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"employee_id"?: string,"id"?: string,"label"?: string | null,"last_seen_at"?: string | null,"org_id"?: string,"revoked_at"?: string | null,"secret_hash"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "devices_employee_id_org_id_fkey"
      columns: ["employee_id","org_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"employee_pins": {
                  Row: {
                    "employee_id": string,"failed": number,"locked_at": string | null,"org_id": string,"pin_hash": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "employee_id": string,"failed"?: number,"locked_at"?: string | null,"org_id": string,"pin_hash": string,"updated_at"?: string
                  }
                  Update: {
                    "employee_id"?: string,"failed"?: number,"locked_at"?: string | null,"org_id"?: string,"pin_hash"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_pins_employee_id_org_id_fkey"
      columns: ["employee_id","org_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"employee_salaries": {
                  Row: {
                    "created_at": string,"created_by": string | null,"effective_from": string,"employee_id": string,"id": string,"monthly_paise": number,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"effective_from": string,"employee_id": string,"id"?: string,"monthly_paise": number,"org_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"effective_from"?: string,"employee_id"?: string,"id"?: string,"monthly_paise"?: number,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_salaries_employee_id_org_id_fkey"
      columns: ["employee_id","org_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "employee_salaries_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"employees": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"join_date": string,"leave_date": string | null,"name": string,"org_id": string,"phone": string | null,"shift_end": string | null,"shift_start": string | null,"shop_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"join_date": string,"leave_date"?: string | null,"name": string,"org_id": string,"phone"?: string | null,"shift_end"?: string | null,"shift_start"?: string | null,"shop_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"join_date"?: string,"leave_date"?: string | null,"name"?: string,"org_id"?: string,"phone"?: string | null,"shift_end"?: string | null,"shift_start"?: string | null,"shop_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "employees_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_shop_id_org_id_fkey"
      columns: ["shop_id","org_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"holidays": {
                  Row: {
                    "created_at": string,"day": string,"id": string,"name": string,"org_id": string,"shop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"id"?: string,"name": string,"org_id": string,"shop_id": string
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"id"?: string,"name"?: string,"org_id"?: string,"shop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "holidays_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "holidays_shop_id_org_id_fkey"
      columns: ["shop_id","org_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"integration_keys": {
                  Row: {
                    "created_at": string,"created_by": string | null,"hint": string,"id": string,"key_hash": string,"last_used_at": string | null,"org_id": string,"provider": string,"revoked_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"hint": string,"id"?: string,"key_hash": string,"last_used_at"?: string | null,"org_id": string,"provider"?: string,"revoked_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"hint"?: string,"id"?: string,"key_hash"?: string,"last_used_at"?: string | null,"org_id"?: string,"provider"?: string,"revoked_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_keys_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"join_codes": {
                  Row: {
                    "code_hash": string,"created_at": string,"created_by": string | null,"employee_id": string,"expires_at": string,"id": string,"org_id": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"created_at"?: string,"created_by"?: string | null,"employee_id": string,"expires_at": string,"id"?: string,"org_id": string,"used_at"?: string | null
                  }
                  Update: {
                    "code_hash"?: string,"created_at"?: string,"created_by"?: string | null,"employee_id"?: string,"expires_at"?: string,"id"?: string,"org_id"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "join_codes_employee_id_org_id_fkey"
      columns: ["employee_id","org_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"org_id": string,"role": Database["public"]['Enums']["org_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"org_id": string,"role": Database["public"]['Enums']["org_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"org_id"?: string,"role"?: Database["public"]['Enums']["org_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"orgs": {
                  Row: {
                    "city": string | null,"created_at": string,"customer_id": string,"employee_limit": number,"grace_days": number,"id": string,"modules": (string)[],"name": string,"owner_mobile": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"created_at"?: string,"customer_id": string,"employee_limit"?: number,"grace_days"?: number,"id"?: string,"modules"?: (string)[],"name": string,"owner_mobile"?: string | null
                  }
                  Update: {
                    "city"?: string | null,"created_at"?: string,"customer_id"?: string,"employee_limit"?: number,"grace_days"?: number,"id"?: string,"modules"?: (string)[],"name"?: string,"owner_mobile"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"payouts": {
                  Row: {
                    "amount_paise": number,"created_at": string,"created_by": string | null,"day": string,"employee_id": string,"for_month": string,"id": string,"mode": Database["public"]['Enums']["pay_mode"],"note": string | null,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"created_by"?: string | null,"day": string,"employee_id": string,"for_month": string,"id"?: string,"mode"?: Database["public"]['Enums']["pay_mode"],"note"?: string | null,"org_id": string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"created_by"?: string | null,"day"?: string,"employee_id"?: string,"for_month"?: string,"id"?: string,"mode"?: Database["public"]['Enums']["pay_mode"],"note"?: string | null,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payouts_employee_id_org_id_fkey"
      columns: ["employee_id","org_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"id": string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"shop_rules": {
                  Row: {
                    "closes": string,"created_at": string,"created_by": string | null,"early_min": number,"effective_from": string,"free_lates": number,"grace_min": number,"id": string,"lat": number,"late_fine_every": boolean,"late_fine_paise": number,"lng": number,"max_accuracy_m": number,"opens": string,"org_id": string,"radius_m": number,"shop_id": string,"weekly_off": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "closes": string,"created_at"?: string,"created_by"?: string | null,"early_min"?: number,"effective_from": string,"free_lates"?: number,"grace_min"?: number,"id"?: string,"lat": number,"late_fine_every"?: boolean,"late_fine_paise"?: number,"lng": number,"max_accuracy_m"?: number,"opens": string,"org_id": string,"radius_m"?: number,"shop_id": string,"weekly_off"?: (number)[]
                  }
                  Update: {
                    "closes"?: string,"created_at"?: string,"created_by"?: string | null,"early_min"?: number,"effective_from"?: string,"free_lates"?: number,"grace_min"?: number,"id"?: string,"lat"?: number,"late_fine_every"?: boolean,"late_fine_paise"?: number,"lng"?: number,"max_accuracy_m"?: number,"opens"?: string,"org_id"?: string,"radius_m"?: number,"shop_id"?: string,"weekly_off"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_rules_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shop_rules_shop_id_org_id_fkey"
      columns: ["shop_id","org_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"shops": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"org_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shops_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"subscription_periods": {
                  Row: {
                    "amount_paise": number,"created_at": string,"ends_on": string,"id": string,"note": string | null,"org_id": string,"paid_on": string | null,"reference": string | null,"starts_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise"?: number,"created_at"?: string,"ends_on": string,"id"?: string,"note"?: string | null,"org_id": string,"paid_on"?: string | null,"reference"?: string | null,"starts_on": string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"ends_on"?: string,"id"?: string,"note"?: string | null,"org_id"?: string,"paid_on"?: string | null,"reference"?: string | null,"starts_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_periods_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_employees":
{ Args: { "p_rows": Json,"p_shop": string }; Returns: Json
                           },
"add_holiday":
{ Args: { "p_day": string,"p_name": string,"p_shop": string }; Returns: undefined
                           },
"add_shop":
{ Args: { "p_copy_from": string,"p_name": string,"p_org": string }; Returns: string
                           },
"checkin_rules":
{ Args: { "p_employee": string }; Returns: Json
                           },
"correct_checkin":
{ Args: { "p_day": string,"p_employee": string,"p_in": string,"p_note": string,"p_out": string }; Returns: undefined
                           },
"create_integration_key":
{ Args: { "p_org": string }; Returns: string
                           },
"create_join_code":
{ Args: { "p_employee": string }; Returns: Json
                           },
"delete_employee":
{ Args: { "p_employee": string }; Returns: undefined
                           },
"delete_money_entry":
{ Args: { "p_id": string,"p_kind": string }; Returns: undefined
                           },
"half_day_checkout":
{ Args: { "p_employee": string,"p_note": string }; Returns: Json
                           },
"health":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"hq_add_admin":
{ Args: { "p_email": string,"p_name": string,"p_org": string }; Returns: string
                           },
"hq_add_shop":
{ Args: { "p_closes": string,"p_lat": number,"p_lng": number,"p_name": string,"p_opens": string,"p_org": string }; Returns: string
                           },
"hq_client":
{ Args: { "p_org": string }; Returns: Json
                           },
"hq_delete_period":
{ Args: { "p_id": string,"p_org": string }; Returns: undefined
                           },
"hq_list_clients":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"hq_next_customer_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"hq_save_period":
{ Args: { "p": Json }; Returns: string
                           },
"hq_update_client":
{ Args: { "p": Json }; Returns: undefined
                           },
"integration_attendance":
{ Args: { "p_from": string,"p_key": string,"p_to": string }; Returns: Json
                           },
"join_code_lookup":
{ Args: { "p_code": string }; Returns: Json
                           },
"live_status":
{ Args: { "p_org": string }; Returns: {
              "employee_id": string,"half_day": boolean,"in_at": string,"late": boolean,"name": string,"out_at": string,"shop_id": string,"status": string
            }[]
                           },
"mark_day":
{ Args: { "p_day": string,"p_employee": string,"p_half_day": boolean,"p_note": string,"p_status": string }; Returns: undefined
                           },
"my_subscription":
{ Args: { "p_org": string }; Returns: Json
                           },
"record_advance":
{ Args: { "p_amount_paise": number,"p_day": string,"p_employee": string,"p_mode": string,"p_note": string }; Returns: undefined
                           },
"record_checkin":
{ Args: { "p_accuracy_m": number,"p_device": string,"p_distance_m": number,"p_employee": string }; Returns: Json
                           },
"record_checkout":
{ Args: { "p_employee": string }; Returns: Json
                           },
"record_payout":
{ Args: { "p_amount_paise": number,"p_day": string,"p_employee": string,"p_for_month": string,"p_mode": string,"p_note": string }; Returns: undefined
                           },
"redeem_join_code":
{ Args: { "p_code": string,"p_device_secret": string,"p_label": string,"p_pin": string,"p_user_id": string }; Returns: Json
                           },
"remove_holiday":
{ Args: { "p_holiday": string }; Returns: undefined
                           },
"rename_shop":
{ Args: { "p_name": string,"p_shop": string }; Returns: undefined
                           },
"reset_pin":
{ Args: { "p_employee": string }; Returns: Json
                           },
"revoke_device":
{ Args: { "p_employee": string }; Returns: undefined
                           },
"revoke_integration_key":
{ Args: { "p_org": string }; Returns: undefined
                           },
"save_rules":
{ Args: { "p_closes": string,"p_effective_from": string,"p_free_lates": number,"p_grace_min": number,"p_lat": number,"p_late_fine_every": boolean,"p_late_fine_paise": number,"p_lng": number,"p_max_accuracy_m": number,"p_opens": string,"p_radius_m": number,"p_shop": string,"p_weekly_off": (number)[] }; Returns: undefined
                           },
"set_employee_active":
{ Args: { "p_active": boolean,"p_employee": string }; Returns: undefined
                           },
"set_employee_shift":
{ Args: { "p_employee": string,"p_end"?: string,"p_start": string }; Returns: undefined
                           },
"set_employee_shop":
{ Args: { "p_employee": string,"p_shop": string }; Returns: undefined
                           },
"setup_client":
{ Args: { "p_admins"?: Json,"p_business": string,"p_closes": string,"p_customer_id": string,"p_free_lates"?: number,"p_grace_min"?: number,"p_lat": number,"p_late_fine_every"?: boolean,"p_late_fine_paise"?: number,"p_lng": number,"p_max_accuracy_m"?: number,"p_opens": string,"p_owner_email": string,"p_owner_name": string,"p_owner_password"?: string,"p_radius_m"?: number,"p_shop": string,"p_weekly_off"?: (number)[] }; Returns: Json
                           },
"update_employee":
{ Args: { "p_employee": string,"p_join_date": string,"p_monthly_paise": number,"p_name": string,"p_phone": string,"p_salary_from"?: string }; Returns: undefined
                           },
"verify_device_pin":
{ Args: { "p_device_id": string,"p_device_secret": string,"p_pin": string }; Returns: Json
                           }
          }
          Enums: {
            "day_kind": "present"|"late"|"absent"|"leave"|"paid_leave","org_role": "owner"|"admin"|"employee","pay_mode": "cash"|"upi"|"bank"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "day_kind": ["present", "late", "absent", "leave", "paid_leave"],"org_role": ["owner", "admin", "employee"],"pay_mode": ["cash", "upi", "bank"]
          }
        }
} as const
