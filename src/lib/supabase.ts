import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// ============================================================
// Types (mirror the schema)
// ============================================================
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
  weather_data: Record<string, unknown> | null;
  bittensor_state: Record<string, unknown> | null;

  incident_type: 'fire' | 'water' | 'power' | 'cooling' | 'equipment' | 'unknown' | null;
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

  coverage_property: 'applies' | 'review' | 'excluded' | 'unknown';
  coverage_equipment_breakdown: 'applies' | 'review' | 'excluded' | 'unknown';
  coverage_business_interruption: 'applies' | 'review' | 'excluded' | 'unknown';
  coverage_flood: 'applies' | 'review' | 'excluded' | 'unknown';
  coverage_notes: string | null;

  claim_data: Record<string, unknown>;
}

export interface IncidentMessage {
  id: string;
  created_at: string;
  incident_id: string;
  role: 'assistant' | 'user';
  content: string;
  extracted_fields: Record<string, unknown>;
}

export interface IncidentDocument {
  id: string;
  created_at: string;
  incident_id: string;
  doc_type: string;
  label: string;
  status: 'auto_collected' | 'pending' | 'missing' | 'uploaded';
  source: string | null;
  data: Record<string, unknown> | null;
  file_url: string | null;
  instructions: string | null;
  required_for_claim: boolean;
  priority: number;
}

// ============================================================
// Incident operations
// ============================================================
export async function createIncident(
  facilityId: string,
  facilityName: string,
  facilityAddress?: string,
  policyNumber?: string
): Promise<Incident> {
  const { data, error } = await supabase
    .from('incidents')
    .insert({
      facility_id: facilityId,
      facility_name: facilityName,
      facility_address: facilityAddress,
      policy_number: policyNumber,
      status: 'active',
      declared_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateIncident(
  id: string,
  fields: Partial<Incident>
): Promise<void> {
  const { error } = await supabase.from('incidents').update(fields).eq('id', id);
  if (error) throw error;
}

export async function getIncident(id: string): Promise<Incident> {
  const { data, error } = await supabase
    .from('incidents')
    .select()
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
}

// ============================================================
// Message operations
// ============================================================
export async function saveMessage(
  incidentId: string,
  role: 'assistant' | 'user',
  content: string,
  extractedFields: Record<string, unknown> = {}
): Promise<IncidentMessage> {
  const { data, error } = await supabase
    .from('incident_messages')
    .insert({ incident_id: incidentId, role, content, extracted_fields: extractedFields })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getMessages(incidentId: string): Promise<IncidentMessage[]> {
  const { data, error } = await supabase
    .from('incident_messages')
    .select()
    .eq('incident_id', incidentId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

// ============================================================
// Document operations
// ============================================================
export async function initDocumentChecklist(
  incidentId: string,
  incidentType: string
): Promise<void> {
  const baseDocs: Omit<IncidentDocument, 'id' | 'created_at'>[] = [
    {
      incident_id: incidentId,
      doc_type: 'incident_declaration',
      label: 'Incident timestamp & declaration',
      status: 'auto_collected',
      source: 'system',
      data: { declared_at: new Date().toISOString() },
      file_url: null,
      instructions: null,
      required_for_claim: true,
      priority: 1,
    },
    {
      incident_id: incidentId,
      doc_type: 'btc_price',
      label: 'BTC price at incident time',
      status: 'auto_collected',
      source: 'coingecko',
      data: null,
      file_url: null,
      instructions: null,
      required_for_claim: true,
      priority: 1,
    },
    {
      incident_id: incidentId,
      doc_type: 'hash_rate_history',
      label: 'Hash rate baseline (90-day avg)',
      status: 'pending',
      source: 'pool_api',
      data: null,
      file_url: null,
      instructions: 'Provide your mining pool API key in Settings to auto-collect this.',
      required_for_claim: true,
      priority: 1,
    },
    {
      incident_id: incidentId,
      doc_type: 'bittensor_state',
      label: 'Bittensor subnet state at T+0',
      status: 'auto_collected',
      source: 'bittensor',
      data: null,
      file_url: null,
      instructions: null,
      required_for_claim: true,
      priority: 1,
    },
    {
      incident_id: incidentId,
      doc_type: 'weather',
      label: 'Weather data at incident location',
      status: 'auto_collected',
      source: 'open_meteo',
      data: null,
      file_url: null,
      instructions: null,
      required_for_claim: false,
      priority: 4,
    },
    {
      incident_id: incidentId,
      doc_type: 'sov',
      label: 'Statement of Values — ASIC inventory',
      status: 'missing',
      source: null,
      data: null,
      file_url: null,
      instructions:
        'Upload a spreadsheet listing every ASIC: model, serial number, quantity, and purchase price. This is the most important document for your property claim.',
      required_for_claim: true,
      priority: 1,
    },
    {
      incident_id: incidentId,
      doc_type: 'photos',
      label: 'Photographic evidence of damage',
      status: 'missing',
      source: null,
      data: null,
      file_url: null,
      instructions:
        'Photograph all affected equipment BEFORE any mitigation or cleanup begins. This preserves your right to claim replacement value instead of ACV (depreciated value).',
      required_for_claim: true,
      priority: 1,
    },
    {
      incident_id: incidentId,
      doc_type: 'utility_statements',
      label: '12-month utility / ERCOT statements',
      status: 'missing',
      source: null,
      data: null,
      file_url: null,
      instructions:
        'Download from your utility portal or ERCOT account. Required for business interruption claim to establish baseline power consumption.',
      required_for_claim: true,
      priority: 2,
    },
  ];

  // Add fire-specific docs
  if (incidentType === 'fire') {
    baseDocs.push({
      incident_id: incidentId,
      doc_type: 'fire_report',
      label: 'Fire department incident report',
      status: 'missing',
      source: null,
      data: null,
      file_url: null,
      instructions:
        'Request from your local fire department within 48 hours. Ask specifically for the Fire Incident Report with cause determination. Reference your incident date and address.',
      required_for_claim: true,
      priority: 1,
    });
  }

  const { error } = await supabase.from('incident_documents').insert(baseDocs);
  if (error) throw error;
}

export async function updateDocumentStatus(
  incidentId: string,
  docType: string,
  status: IncidentDocument['status'],
  data?: Record<string, unknown>
): Promise<void> {
  const { error } = await supabase
    .from('incident_documents')
    .update({ status, ...(data ? { data } : {}) })
    .eq('incident_id', incidentId)
    .eq('doc_type', docType);
  if (error) throw error;
}

export async function getDocuments(incidentId: string): Promise<IncidentDocument[]> {
  const { data, error } = await supabase
    .from('incident_documents')
    .select()
    .eq('incident_id', incidentId)
    .order('priority', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

// ============================================================
// Realtime subscriptions
// ============================================================
export function subscribeToIncident(
  incidentId: string,
  onUpdate: (incident: Incident) => void
) {
  return supabase
    .channel(`incident:${incidentId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'incidents', filter: `id=eq.${incidentId}` },
      (payload) => onUpdate(payload.new as Incident)
    )
    .subscribe();
}

export function subscribeToMessages(
  incidentId: string,
  onNew: (message: IncidentMessage) => void
) {
  return supabase
    .channel(`messages:${incidentId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'incident_messages',
        filter: `incident_id=eq.${incidentId}`,
      },
      (payload) => onNew(payload.new as IncidentMessage)
    )
    .subscribe();
}

export function subscribeToDocuments(
  incidentId: string,
  onChange: (doc: IncidentDocument) => void
) {
  return supabase
    .channel(`docs:${incidentId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'incident_documents',
        filter: `incident_id=eq.${incidentId}`,
      },
      (payload) => onChange(payload.new as IncidentDocument)
    )
    .subscribe();
}
