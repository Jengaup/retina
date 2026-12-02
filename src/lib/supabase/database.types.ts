
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ai_assessments": {
                  Row: {
                    "analyzed_at": string,"created_at": string,"external_study_id": string,"id": string,"idempotency_key": string,"is_simulated": boolean,"left_eye_quality": Database["public"]['Enums']["image_quality"] | null,"left_eye_result": Database["public"]['Enums']["ai_result"] | null,"limitations": string,"model_version": string,"operational_recommendation": string,"organization_id": string,"overall_result": Database["public"]['Enums']["ai_result"],"provider": string,"raw_response": NonNullable<Json>,"right_eye_quality": Database["public"]['Enums']["image_quality"] | null,"right_eye_result": Database["public"]['Enums']["ai_result"] | null,"screening_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "analyzed_at": string,"created_at"?: string,"external_study_id": string,"id"?: string,"idempotency_key": string,"is_simulated"?: boolean,"left_eye_quality"?: Database["public"]['Enums']["image_quality"] | null,"left_eye_result"?: Database["public"]['Enums']["ai_result"] | null,"limitations": string,"model_version": string,"operational_recommendation": string,"organization_id": string,"overall_result": Database["public"]['Enums']["ai_result"],"provider": string,"raw_response": NonNullable<Json>,"right_eye_quality"?: Database["public"]['Enums']["image_quality"] | null,"right_eye_result"?: Database["public"]['Enums']["ai_result"] | null,"screening_id": string
                  }
                  Update: {
                    "analyzed_at"?: string,"created_at"?: string,"external_study_id"?: string,"id"?: string,"idempotency_key"?: string,"is_simulated"?: boolean,"left_eye_quality"?: Database["public"]['Enums']["image_quality"] | null,"left_eye_result"?: Database["public"]['Enums']["ai_result"] | null,"limitations"?: string,"model_version"?: string,"operational_recommendation"?: string,"organization_id"?: string,"overall_result"?: Database["public"]['Enums']["ai_result"],"provider"?: string,"raw_response"?: NonNullable<Json>,"right_eye_quality"?: Database["public"]['Enums']["image_quality"] | null,"right_eye_result"?: Database["public"]['Enums']["ai_result"] | null,"screening_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_assessments_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_assessments_screening_id_organization_id_fkey"
      columns: ["screening_id","organization_id"]
isOneToOne: false
      referencedRelation: "screenings"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"notes": string | null,"organization_id": string,"patient_id": string,"referral_id": string,"referral_provider_id": string,"scheduled_for": string,"status": Database["public"]['Enums']["appointment_status"],"transport_arranged": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"notes"?: string | null,"organization_id": string,"patient_id": string,"referral_id": string,"referral_provider_id": string,"scheduled_for": string,"status"?: Database["public"]['Enums']["appointment_status"],"transport_arranged"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"notes"?: string | null,"organization_id"?: string,"patient_id"?: string,"referral_id"?: string,"referral_provider_id"?: string,"scheduled_for"?: string,"status"?: Database["public"]['Enums']["appointment_status"],"transport_arranged"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_patient_id_organization_id_fkey"
      columns: ["patient_id","organization_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "appointments_referral_id_organization_id_fkey"
      columns: ["referral_id","organization_id"]
isOneToOne: false
      referencedRelation: "referrals"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "appointments_referral_provider_id_organization_id_fkey"
      columns: ["referral_provider_id","organization_id"]
isOneToOne: false
      referencedRelation: "referral_providers"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"audit_events": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"entity_id": string | null,"entity_type": string,"id": number,"organization_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type": string,"id"?: never,"organization_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"organization_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"clinical_reviews": {
                  Row: {
                    "ai_assessment_id": string,"created_at": string,"decision": Database["public"]['Enums']["review_decision"],"id": string,"observations": string | null,"organization_id": string,"reviewed_at": string,"reviewer_id": string,"screening_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_assessment_id": string,"created_at"?: string,"decision": Database["public"]['Enums']["review_decision"],"id"?: string,"observations"?: string | null,"organization_id": string,"reviewed_at"?: string,"reviewer_id": string,"screening_id": string
                  }
                  Update: {
                    "ai_assessment_id"?: string,"created_at"?: string,"decision"?: Database["public"]['Enums']["review_decision"],"id"?: string,"observations"?: string | null,"organization_id"?: string,"reviewed_at"?: string,"reviewer_id"?: string,"screening_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinical_reviews_ai_assessment_id_organization_id_fkey"
      columns: ["ai_assessment_id","organization_id"]
isOneToOne: false
      referencedRelation: "ai_assessments"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "clinical_reviews_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinical_reviews_screening_id_organization_id_fkey"
      columns: ["screening_id","organization_id"]
isOneToOne: false
      referencedRelation: "screenings"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"consents": {
                  Row: {
                    "accepts_reminders": boolean,"created_at": string,"document_version": string,"id": string,"language": Database["public"]['Enums']["preferred_language"],"obtained_at": string,"obtained_by": string,"organization_id": string,"patient_id": string,"signature_data": string | null,"signed_name": string,"status": Database["public"]['Enums']["consent_status"],"updated_at": string,"withdrawal_reason": string | null,"withdrawn_at": string | null,"withdrawn_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepts_reminders"?: boolean,"created_at"?: string,"document_version": string,"id"?: string,"language"?: Database["public"]['Enums']["preferred_language"],"obtained_at"?: string,"obtained_by": string,"organization_id": string,"patient_id": string,"signature_data"?: string | null,"signed_name": string,"status"?: Database["public"]['Enums']["consent_status"],"updated_at"?: string,"withdrawal_reason"?: string | null,"withdrawn_at"?: string | null,"withdrawn_by"?: string | null
                  }
                  Update: {
                    "accepts_reminders"?: boolean,"created_at"?: string,"document_version"?: string,"id"?: string,"language"?: Database["public"]['Enums']["preferred_language"],"obtained_at"?: string,"obtained_by"?: string,"organization_id"?: string,"patient_id"?: string,"signature_data"?: string | null,"signed_name"?: string,"status"?: Database["public"]['Enums']["consent_status"],"updated_at"?: string,"withdrawal_reason"?: string | null,"withdrawn_at"?: string | null,"withdrawn_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "consents_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consents_patient_id_organization_id_fkey"
      columns: ["patient_id","organization_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"eye_images": {
                  Row: {
                    "created_at": string,"exif_stripped": boolean,"eye": Database["public"]['Enums']["eye_side"],"height": number,"id": string,"is_current": boolean,"mime_type": string,"organization_id": string,"quality_flags": NonNullable<Json>,"retention_until": string | null,"screening_id": string,"sha256": string,"size_bytes": number,"storage_bucket": string,"storage_path": string,"superseded_at": string | null,"superseded_reason": string | null,"uploaded_by": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"exif_stripped"?: boolean,"eye": Database["public"]['Enums']["eye_side"],"height": number,"id"?: string,"is_current"?: boolean,"mime_type": string,"organization_id": string,"quality_flags"?: NonNullable<Json>,"retention_until"?: string | null,"screening_id": string,"sha256": string,"size_bytes": number,"storage_bucket"?: string,"storage_path": string,"superseded_at"?: string | null,"superseded_reason"?: string | null,"uploaded_by": string,"width": number
                  }
                  Update: {
                    "created_at"?: string,"exif_stripped"?: boolean,"eye"?: Database["public"]['Enums']["eye_side"],"height"?: number,"id"?: string,"is_current"?: boolean,"mime_type"?: string,"organization_id"?: string,"quality_flags"?: NonNullable<Json>,"retention_until"?: string | null,"screening_id"?: string,"sha256"?: string,"size_bytes"?: number,"storage_bucket"?: string,"storage_path"?: string,"superseded_at"?: string | null,"superseded_reason"?: string | null,"uploaded_by"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "eye_images_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "eye_images_screening_id_organization_id_fkey"
      columns: ["screening_id","organization_id"]
isOneToOne: false
      referencedRelation: "screenings"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"follow_up_attempts": {
                  Row: {
                    "attempted_at": string,"attempted_by": string,"created_at": string,"id": string,"method": Database["public"]['Enums']["contact_method"],"notes": string | null,"organization_id": string,"outcome": Database["public"]['Enums']["follow_up_outcome"],"patient_id": string,"referral_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempted_at"?: string,"attempted_by": string,"created_at"?: string,"id"?: string,"method": Database["public"]['Enums']["contact_method"],"notes"?: string | null,"organization_id": string,"outcome": Database["public"]['Enums']["follow_up_outcome"],"patient_id": string,"referral_id": string
                  }
                  Update: {
                    "attempted_at"?: string,"attempted_by"?: string,"created_at"?: string,"id"?: string,"method"?: Database["public"]['Enums']["contact_method"],"notes"?: string | null,"organization_id"?: string,"outcome"?: Database["public"]['Enums']["follow_up_outcome"],"patient_id"?: string,"referral_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "follow_up_attempts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follow_up_attempts_patient_id_organization_id_fkey"
      columns: ["patient_id","organization_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "follow_up_attempts_referral_id_organization_id_fkey"
      columns: ["referral_id","organization_id"]
isOneToOne: false
      referencedRelation: "referrals"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"integration_configs": {
                  Row: {
                    "created_at": string,"display_name": string,"enabled": boolean,"id": string,"kind": Database["public"]['Enums']["integration_kind"],"organization_id": string,"provider_key": string,"secret_env_var": string | null,"settings": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"enabled"?: boolean,"id"?: string,"kind": Database["public"]['Enums']["integration_kind"],"organization_id": string,"provider_key": string,"secret_env_var"?: string | null,"settings"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"enabled"?: boolean,"id"?: string,"kind"?: Database["public"]['Enums']["integration_kind"],"organization_id"?: string,"provider_key"?: string,"secret_env_var"?: string | null,"settings"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_configs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"locations": {
                  Row: {
                    "address": string | null,"created_at": string,"deleted_at": string | null,"id": string,"kind": Database["public"]['Enums']["location_kind"],"municipality": string,"name": string,"organization_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["location_kind"],"municipality": string,"name": string,"organization_id": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["location_kind"],"municipality"?: string,"name"?: string,"organization_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "locations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "channel": Database["public"]['Enums']["notification_channel"],"created_at": string,"id": string,"organization_id": string,"patient_id": string | null,"payload": NonNullable<Json>,"provider_message_id": string | null,"read_at": string | null,"recipient_user_id": string | null,"related_entity_id": string | null,"related_entity_type": string | null,"scheduled_for": string,"sent_at": string | null,"status": Database["public"]['Enums']["notification_status"],"status_detail": string | null,"template_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel"?: Database["public"]['Enums']["notification_channel"],"created_at"?: string,"id"?: string,"organization_id": string,"patient_id"?: string | null,"payload"?: NonNullable<Json>,"provider_message_id"?: string | null,"read_at"?: string | null,"recipient_user_id"?: string | null,"related_entity_id"?: string | null,"related_entity_type"?: string | null,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["notification_status"],"status_detail"?: string | null,"template_key": string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["notification_channel"],"created_at"?: string,"id"?: string,"organization_id"?: string,"patient_id"?: string | null,"payload"?: NonNullable<Json>,"provider_message_id"?: string | null,"read_at"?: string | null,"recipient_user_id"?: string | null,"related_entity_id"?: string | null,"related_entity_type"?: string | null,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["notification_status"],"status_detail"?: string | null,"template_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_patient_id_organization_id_fkey"
      columns: ["patient_id","organization_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"organization_members": {
                  Row: {
                    "active": boolean,"created_at": string,"default_location_id": string | null,"id": string,"invited_by": string | null,"organization_id": string,"role": Database["public"]['Enums']["app_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"default_location_id"?: string | null,"id"?: string,"invited_by"?: string | null,"organization_id": string,"role": Database["public"]['Enums']["app_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"default_location_id"?: string | null,"id"?: string,"invited_by"?: string | null,"organization_id"?: string,"role"?: Database["public"]['Enums']["app_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organization_members_default_location_id_organization_id_fkey"
      columns: ["default_location_id","organization_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "organization_members_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"id": string,"image_retention_days": number,"is_demo": boolean,"name": string,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"image_retention_days"?: number,"is_demo"?: boolean,"name": string,"slug": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"image_retention_days"?: number,"is_demo"?: boolean,"name"?: string,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"patient_contacts": {
                  Row: {
                    "authorized_for_contact": boolean,"created_at": string,"created_by": string | null,"deleted_at": string | null,"full_name": string,"id": string,"organization_id": string,"patient_id": string,"phone": string | null,"relationship": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "authorized_for_contact"?: boolean,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"full_name": string,"id"?: string,"organization_id": string,"patient_id": string,"phone"?: string | null,"relationship"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "authorized_for_contact"?: boolean,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"full_name"?: string,"id"?: string,"organization_id"?: string,"patient_id"?: string,"phone"?: string | null,"relationship"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_contacts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_contacts_patient_id_organization_id_fkey"
      columns: ["patient_id","organization_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"patients": {
                  Row: {
                    "created_at": string,"created_by": string | null,"date_of_birth": string,"deleted_at": string | null,"diabetes_confirmed": boolean,"first_name": string,"full_name_normalized": string | null,"id": string,"last_name": string,"last_retinal_exam_date": string | null,"medical_record_number": string | null,"municipality": string,"needs_transport": boolean,"organization_id": string,"phone": string | null,"phone_digits": string | null,"preferred_contact_method": Database["public"]['Enums']["contact_method"],"preferred_language": Database["public"]['Enums']["preferred_language"],"primary_location_id": string | null,"sex": Database["public"]['Enums']["sex_recorded"] | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"date_of_birth": string,"deleted_at"?: string | null,"diabetes_confirmed"?: boolean,"first_name": string,"full_name_normalized"?: never,"id"?: string,"last_name": string,"last_retinal_exam_date"?: string | null,"medical_record_number"?: string | null,"municipality": string,"needs_transport"?: boolean,"organization_id": string,"phone"?: string | null,"phone_digits"?: never,"preferred_contact_method"?: Database["public"]['Enums']["contact_method"],"preferred_language"?: Database["public"]['Enums']["preferred_language"],"primary_location_id"?: string | null,"sex"?: Database["public"]['Enums']["sex_recorded"] | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"date_of_birth"?: string,"deleted_at"?: string | null,"diabetes_confirmed"?: boolean,"first_name"?: string,"full_name_normalized"?: never,"id"?: string,"last_name"?: string,"last_retinal_exam_date"?: string | null,"medical_record_number"?: string | null,"municipality"?: string,"needs_transport"?: boolean,"organization_id"?: string,"phone"?: string | null,"phone_digits"?: never,"preferred_contact_method"?: Database["public"]['Enums']["contact_method"],"preferred_language"?: Database["public"]['Enums']["preferred_language"],"primary_location_id"?: string | null,"sex"?: Database["public"]['Enums']["sex_recorded"] | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "patients_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patients_primary_location_id_organization_id_fkey"
      columns: ["primary_location_id","organization_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string | null,"full_name": string,"id": string,"preferred_language": Database["public"]['Enums']["preferred_language"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string,"id": string,"preferred_language"?: Database["public"]['Enums']["preferred_language"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"preferred_language"?: Database["public"]['Enums']["preferred_language"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"referral_providers": {
                  Row: {
                    "active": boolean,"address": string | null,"created_at": string,"deleted_at": string | null,"id": string,"municipality": string | null,"name": string,"notes": string | null,"organization_id": string,"phone": string | null,"specialty": Database["public"]['Enums']["provider_specialty"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"address"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"municipality"?: string | null,"name": string,"notes"?: string | null,"organization_id": string,"phone"?: string | null,"specialty": Database["public"]['Enums']["provider_specialty"],"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"address"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"municipality"?: string | null,"name"?: string,"notes"?: string | null,"organization_id"?: string,"phone"?: string | null,"specialty"?: Database["public"]['Enums']["provider_specialty"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "referral_providers_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"referrals": {
                  Row: {
                    "auto_created": boolean,"closed_at": string | null,"closed_by": string | null,"closure_reason": string | null,"created_at": string,"created_by": string | null,"due_by": string | null,"id": string,"organization_id": string,"outcome_notes": string | null,"patient_id": string,"priority": Database["public"]['Enums']["referral_priority"],"reason": string,"referral_provider_id": string | null,"requested_at": string,"screening_id": string,"specialist_evaluation_completed": boolean,"status": Database["public"]['Enums']["referral_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_created"?: boolean,"closed_at"?: string | null,"closed_by"?: string | null,"closure_reason"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_by"?: string | null,"id"?: string,"organization_id": string,"outcome_notes"?: string | null,"patient_id": string,"priority"?: Database["public"]['Enums']["referral_priority"],"reason": string,"referral_provider_id"?: string | null,"requested_at"?: string,"screening_id": string,"specialist_evaluation_completed"?: boolean,"status"?: Database["public"]['Enums']["referral_status"],"updated_at"?: string
                  }
                  Update: {
                    "auto_created"?: boolean,"closed_at"?: string | null,"closed_by"?: string | null,"closure_reason"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_by"?: string | null,"id"?: string,"organization_id"?: string,"outcome_notes"?: string | null,"patient_id"?: string,"priority"?: Database["public"]['Enums']["referral_priority"],"reason"?: string,"referral_provider_id"?: string | null,"requested_at"?: string,"screening_id"?: string,"specialist_evaluation_completed"?: boolean,"status"?: Database["public"]['Enums']["referral_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "referrals_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "referrals_patient_id_organization_id_fkey"
      columns: ["patient_id","organization_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "referrals_referral_provider_id_organization_id_fkey"
      columns: ["referral_provider_id","organization_id"]
isOneToOne: false
      referencedRelation: "referral_providers"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "referrals_screening_id_organization_id_fkey"
      columns: ["screening_id","organization_id"]
isOneToOne: false
      referencedRelation: "screenings"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"screening_assignments": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"organization_id": string,"patient_id": string,"screening_event_id": string,"status": Database["public"]['Enums']["assignment_status"],"technician_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"organization_id": string,"patient_id": string,"screening_event_id": string,"status"?: Database["public"]['Enums']["assignment_status"],"technician_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"organization_id"?: string,"patient_id"?: string,"screening_event_id"?: string,"status"?: Database["public"]['Enums']["assignment_status"],"technician_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "screening_assignments_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "screening_assignments_patient_id_organization_id_fkey"
      columns: ["patient_id","organization_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "screening_assignments_screening_event_id_organization_id_fkey"
      columns: ["screening_event_id","organization_id"]
isOneToOne: false
      referencedRelation: "screening_events"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"screening_events": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"event_date": string,"id": string,"location_id": string,"name": string,"notes": string | null,"organization_id": string,"status": Database["public"]['Enums']["event_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"event_date": string,"id"?: string,"location_id": string,"name": string,"notes"?: string | null,"organization_id": string,"status"?: Database["public"]['Enums']["event_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"event_date"?: string,"id"?: string,"location_id"?: string,"name"?: string,"notes"?: string | null,"organization_id"?: string,"status"?: Database["public"]['Enums']["event_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "screening_events_location_id_organization_id_fkey"
      columns: ["location_id","organization_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "screening_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"screening_status_transitions": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"from_status": Database["public"]['Enums']["screening_status"] | null,"id": string,"organization_id": string,"reason": string | null,"screening_id": string,"to_status": Database["public"]['Enums']["screening_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"from_status"?: Database["public"]['Enums']["screening_status"] | null,"id"?: string,"organization_id": string,"reason"?: string | null,"screening_id": string,"to_status": Database["public"]['Enums']["screening_status"]
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"from_status"?: Database["public"]['Enums']["screening_status"] | null,"id"?: string,"organization_id"?: string,"reason"?: string | null,"screening_id"?: string,"to_status"?: Database["public"]['Enums']["screening_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "screening_status_transitions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "screening_status_transitions_screening_id_organization_id_fkey"
      columns: ["screening_id","organization_id"]
isOneToOne: false
      referencedRelation: "screenings"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"screenings": {
                  Row: {
                    "ai_provider": string | null,"analysis_attempts": number,"analysis_idempotency_key": string | null,"analysis_submitted_at": string | null,"assignment_id": string | null,"camera_model": string | null,"camera_serial": string | null,"cancelled_reason": string | null,"completed_at": string | null,"consent_id": string | null,"created_at": string,"deleted_at": string | null,"external_study_id": string | null,"id": string,"identity_verified_at": string | null,"identity_verified_by": string | null,"last_error": string | null,"location_id": string,"operator_id": string,"organization_id": string,"patient_id": string,"screening_event_id": string | null,"status": Database["public"]['Enums']["screening_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_provider"?: string | null,"analysis_attempts"?: number,"analysis_idempotency_key"?: string | null,"analysis_submitted_at"?: string | null,"assignment_id"?: string | null,"camera_model"?: string | null,"camera_serial"?: string | null,"cancelled_reason"?: string | null,"completed_at"?: string | null,"consent_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"external_study_id"?: string | null,"id"?: string,"identity_verified_at"?: string | null,"identity_verified_by"?: string | null,"last_error"?: string | null,"location_id": string,"operator_id": string,"organization_id": string,"patient_id": string,"screening_event_id"?: string | null,"status"?: Database["public"]['Enums']["screening_status"],"updated_at"?: string
                  }
                  Update: {
                    "ai_provider"?: string | null,"analysis_attempts"?: number,"analysis_idempotency_key"?: string | null,"analysis_submitted_at"?: string | null,"assignment_id"?: string | null,"camera_model"?: string | null,"camera_serial"?: string | null,"cancelled_reason"?: string | null,"completed_at"?: string | null,"consent_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"external_study_id"?: string | null,"id"?: string,"identity_verified_at"?: string | null,"identity_verified_by"?: string | null,"last_error"?: string | null,"location_id"?: string,"operator_id"?: string,"organization_id"?: string,"patient_id"?: string,"screening_event_id"?: string | null,"status"?: Database["public"]['Enums']["screening_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "screenings_assignment_id_organization_id_fkey"
      columns: ["assignment_id","organization_id"]
isOneToOne: false
      referencedRelation: "screening_assignments"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "screenings_consent_id_organization_id_fkey"
      columns: ["consent_id","organization_id"]
isOneToOne: false
      referencedRelation: "consents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "screenings_location_id_organization_id_fkey"
      columns: ["location_id","organization_id"]
isOneToOne: false
      referencedRelation: "locations"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "screenings_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "screenings_patient_id_organization_id_fkey"
      columns: ["patient_id","organization_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "screenings_screening_event_id_organization_id_fkey"
      columns: ["screening_event_id","organization_id"]
isOneToOne: false
      referencedRelation: "screening_events"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_organization_member":
{ Args: { "p_organization_id": string,"p_role": Database["public"]['Enums']["app_role"],"p_user_id": string }; Returns: string
                           },
"cancel_screening":
{ Args: { "p_reason": string,"p_screening_id": string }; Returns: undefined
                           },
"close_referral":
{ Args: { "p_justification": string,"p_referral_id": string,"p_status": Database["public"]['Enums']["referral_status"] }; Returns: undefined
                           },
"complete_referral":
{ Args: { "p_outcome_notes"?: string,"p_referral_id": string }; Returns: undefined
                           },
"confirm_screening_identity":
{ Args: { "p_screening_id": string }; Returns: Database["public"]['Enums']["screening_status"]
                           },
"create_referral":
{ Args: { "p_due_by"?: string,"p_priority": Database["public"]['Enums']["referral_priority"],"p_provider_id": string,"p_reason": string,"p_screening_id": string }; Returns: string
                           },
"create_screening":
{ Args: { "p_camera_model"?: string,"p_camera_serial"?: string,"p_location_id": string,"p_patient_id": string,"p_screening_event_id"?: string }; Returns: string
                           },
"dashboard_metrics":
{ Args: { "p_organization_id": string }; Returns: Json
                           },
"find_possible_duplicates":
{ Args: { "p_date_of_birth"?: string,"p_exclude_patient_id"?: string,"p_first_name": string,"p_last_name": string,"p_medical_record_number"?: string,"p_organization_id": string,"p_phone"?: string }; Returns: {
              "date_of_birth": string,"first_name": string,"last_name": string,"medical_record_number": string,"municipality": string,"patient_id": string,"phone_last4": string,"reasons": (string)[],"score": number
            }[]
                           },
"log_follow_up_attempt":
{ Args: { "p_method": Database["public"]['Enums']["contact_method"],"p_notes"?: string,"p_outcome": Database["public"]['Enums']["follow_up_outcome"],"p_referral_id": string }; Returns: string
                           },
"log_sensitive_access":
{ Args: { "p_action": string,"p_details"?: Json,"p_entity_id": string,"p_entity_type": string,"p_organization_id": string }; Returns: undefined
                           },
"record_ai_failure":
{ Args: { "p_error": string,"p_idempotency_key": string,"p_screening_id": string }; Returns: undefined
                           },
"record_ai_result":
{ Args: { "p_analyzed_at": string,"p_external_study_id": string,"p_idempotency_key": string,"p_is_simulated": boolean,"p_left_eye_quality": Database["public"]['Enums']["image_quality"],"p_left_eye_result": Database["public"]['Enums']["ai_result"],"p_limitations": string,"p_model_version": string,"p_operational_recommendation": string,"p_overall_result": Database["public"]['Enums']["ai_result"],"p_provider": string,"p_raw_response": Json,"p_right_eye_quality": Database["public"]['Enums']["image_quality"],"p_right_eye_result": Database["public"]['Enums']["ai_result"],"p_screening_id": string }; Returns: string
                           },
"record_consent":
{ Args: { "p_accepts_reminders"?: boolean,"p_document_version": string,"p_language": Database["public"]['Enums']["preferred_language"],"p_patient_id": string,"p_screening_id"?: string,"p_signature_data"?: string,"p_signed_name": string }; Returns: string
                           },
"register_eye_image":
{ Args: { "p_eye": Database["public"]['Enums']["eye_side"],"p_height": number,"p_mime_type": string,"p_quality_flags"?: Json,"p_screening_id": string,"p_sha256": string,"p_size_bytes": number,"p_storage_path": string,"p_width": number }; Returns: string
                           },
"request_analysis":
{ Args: { "p_idempotency_key": string,"p_screening_id": string }; Returns: Json
                           },
"request_image_retake":
{ Args: { "p_eye": Database["public"]['Enums']["eye_side"],"p_reason"?: string,"p_screening_id": string }; Returns: undefined
                           },
"schedule_appointment":
{ Args: { "p_notes"?: string,"p_provider_id"?: string,"p_referral_id": string,"p_scheduled_for": string,"p_transport_arranged"?: boolean }; Returns: string
                           },
"screening_report":
{ Args: { "p_event_id"?: string,"p_from"?: string,"p_group_by": string,"p_location_id"?: string,"p_municipality"?: string,"p_organization_id": string,"p_result"?: Database["public"]['Enums']["ai_result"],"p_status"?: Database["public"]['Enums']["screening_status"],"p_technician_id"?: string,"p_to"?: string }; Returns: {
              "cancelled": number,"completed": number,"group_key": string,"group_label": string,"negative": number,"positive": number,"referrals": number,"referrals_completed": number,"referrals_open": number,"screenings": number,"ungradable": number,"vision_threatening": number
            }[]
                           },
"screening_transition_allowed":
{ Args: { "p_from": Database["public"]['Enums']["screening_status"],"p_to": Database["public"]['Enums']["screening_status"] }; Returns: boolean
                           },
"set_member_role":
{ Args: { "p_active": boolean,"p_member_id": string,"p_role": Database["public"]['Enums']["app_role"] }; Returns: undefined
                           },
"submit_clinical_review":
{ Args: { "p_decision": Database["public"]['Enums']["review_decision"],"p_observations"?: string,"p_screening_id": string }; Returns: string
                           },
"update_appointment_status":
{ Args: { "p_appointment_id": string,"p_notes"?: string,"p_status": Database["public"]['Enums']["appointment_status"] }; Returns: undefined
                           },
"update_referral":
{ Args: { "p_due_by"?: string,"p_priority": Database["public"]['Enums']["referral_priority"],"p_provider_id": string,"p_referral_id": string }; Returns: undefined
                           },
"withdraw_consent":
{ Args: { "p_consent_id": string,"p_reason": string }; Returns: undefined
                           }
          }
          Enums: {
            "ai_result": "no_referable_dr_detected"|"referable_dr_detected"|"vision_threatening_dr_suspected"|"ungradable"|"analysis_error","app_role": "org_admin"|"coordinator"|"technician"|"reviewer","appointment_status": "scheduled"|"completed"|"no_show"|"cancelled"|"rescheduled","assignment_status": "pending"|"checked_in"|"screened"|"no_show"|"cancelled","consent_status": "granted"|"withdrawn","contact_method": "phone"|"sms"|"whatsapp"|"email"|"mail","event_status": "planned"|"in_progress"|"completed"|"cancelled","eye_side": "right"|"left","follow_up_outcome": "reached"|"no_answer"|"voicemail"|"wrong_number"|"declined"|"scheduled","image_quality": "good"|"adequate"|"poor"|"ungradable","integration_kind": "retinal_ai"|"notification","location_kind": "primary_clinic"|"community_center"|"elderly_center"|"mobile_unit"|"other","notification_channel": "internal"|"sms"|"whatsapp"|"email","notification_status": "queued"|"simulated_sent"|"sent"|"failed"|"blocked","preferred_language": "es"|"en","provider_specialty": "optometry"|"ophthalmology"|"retina_specialist","referral_priority": "routine"|"priority"|"urgent","referral_status": "pending"|"contacting"|"scheduled"|"completed"|"declined"|"unable_to_contact"|"cancelled","review_decision": "no_referral_needed"|"refer_routine"|"refer_urgent"|"repeat_imaging","screening_status": "draft"|"consent_pending"|"images_pending"|"ready_for_analysis"|"analysis_in_progress"|"analysis_failed"|"result_available"|"clinical_review_pending"|"referral_required"|"follow_up_in_progress"|"completed"|"cancelled","sex_recorded": "female"|"male"|"unknown"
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "ai_result": ["no_referable_dr_detected", "referable_dr_detected", "vision_threatening_dr_suspected", "ungradable", "analysis_error"],"app_role": ["org_admin", "coordinator", "technician", "reviewer"],"appointment_status": ["scheduled", "completed", "no_show", "cancelled", "rescheduled"],"assignment_status": ["pending", "checked_in", "screened", "no_show", "cancelled"],"consent_status": ["granted", "withdrawn"],"contact_method": ["phone", "sms", "whatsapp", "email", "mail"],"event_status": ["planned", "in_progress", "completed", "cancelled"],"eye_side": ["right", "left"],"follow_up_outcome": ["reached", "no_answer", "voicemail", "wrong_number", "declined", "scheduled"],"image_quality": ["good", "adequate", "poor", "ungradable"],"integration_kind": ["retinal_ai", "notification"],"location_kind": ["primary_clinic", "community_center", "elderly_center", "mobile_unit", "other"],"notification_channel": ["internal", "sms", "whatsapp", "email"],"notification_status": ["queued", "simulated_sent", "sent", "failed", "blocked"],"preferred_language": ["es", "en"],"provider_specialty": ["optometry", "ophthalmology", "retina_specialist"],"referral_priority": ["routine", "priority", "urgent"],"referral_status": ["pending", "contacting", "scheduled", "completed", "declined", "unable_to_contact", "cancelled"],"review_decision": ["no_referral_needed", "refer_routine", "refer_urgent", "repeat_imaging"],"screening_status": ["draft", "consent_pending", "images_pending", "ready_for_analysis", "analysis_in_progress", "analysis_failed", "result_available", "clinical_review_pending", "referral_required", "follow_up_in_progress", "completed", "cancelled"],"sex_recorded": ["female", "male", "unknown"]
          }
        }
} as const
