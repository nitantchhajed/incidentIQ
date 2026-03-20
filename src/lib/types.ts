export type IncidentType = 'fire' | 'water' | 'power' | 'cooling' | 'equipment' | 'unknown';
export type CoverageStatus = 'applies' | 'review' | 'excluded' | 'unknown';
export type DocStatus = 'auto_collected' | 'pending' | 'missing' | 'uploaded';
export type AdjusterDecision = 'approved' | 'flagged' | 'excluded' | 'pending';

export interface CoverageDecision {
  id: string;
  incident_id: string;
  coverage_line: string;
  decision: AdjusterDecision;
  decided_by: string | null;
  notes: string | null;
  created_at: string;
}

export interface Incident {
  id: string;
  created_at: string;
  declared_at: string;
  facility_id: string;
  facility_name: string;
  facility_address: string | null;
  policy_number: string | null;
  status: 'active' | 'contained' | 'resolved';
  btc_price_usd: number | null;
  hash_rate_baseline_ths: number | null;
  hash_rate_at_incident_ths: number | null;
  weather_data: any | null;
  bittensor_state: any | null;
  incident_type: IncidentType | null;
  affected_area: string | null;
  asic_count_affected: number | null;
  asic_models: string[] | null;
  cooling_status: string | null;
  electrical_status: string | null;
  personnel_safe: boolean | null;
  fire_suppression_activated: boolean | null;
  access_restricted: boolean | null;
  fire_dept_called: boolean | null;
  utilities_shut_off: boolean | null;
  bi_loss_per_hour_usd: number | null;
  estimated_recovery_days_min: number | null;
  estimated_recovery_days_max: number | null;
  coverage_property: CoverageStatus;
  coverage_equipment_breakdown: CoverageStatus;
  coverage_business_interruption: CoverageStatus;
  coverage_flood: CoverageStatus;
  coverage_notes: string | null;
  claim_data: any;
  hash_rate_restored_pct?: number | null;
}

export interface IncidentMessage {
  id: string;
  created_at: string;
  incident_id: string;
  role: 'assistant' | 'user';
  content: string;
  extracted_fields: any;
}

export interface IncidentDocument {
  id: string;
  created_at: string;
  incident_id: string;
  doc_type: string;
  label: string;
  status: DocStatus;
  source: string | null;
  data: any | null;
  file_url: string | null;
  instructions: string | null;
  required_for_claim: boolean;
  priority: number;
}

export interface RecoveryMilestone {
  id: string;
  incident_id: string;
  milestone_type: string;
  target_date: string | null;
  completed_at: string | null;
  notes: string | null;
  reported_by: string | null;
}
