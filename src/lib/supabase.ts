import { createClient } from '@supabase/supabase-js';
import { Incident, IncidentMessage, IncidentDocument, RecoveryMilestone, IncidentType } from './types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder'
);

export async function createIncident(data: Partial<Incident>) {
  const { data: incident, error } = await supabase
    .from('incidents')
    .insert([data])
    .select()
    .single();
  if (error) throw error;
  return incident as Incident;
}

export async function updateIncident(id: string, data: Partial<Incident>) {
  const { data: incident, error } = await supabase
    .from('incidents')
    .update(data)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return incident as Incident;
}

export async function getIncident(id: string) {
  const { data: incident, error } = await supabase
    .from('incidents')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return incident as Incident;
}

export async function saveMessage(data: Partial<IncidentMessage>) {
  const { data: message, error } = await supabase
    .from('incident_messages')
    .insert([data])
    .select()
    .single();
  if (error) throw error;
  return message as IncidentMessage;
}

export async function getMessages(incidentId: string) {
  const { data: messages, error } = await supabase
    .from('incident_messages')
    .select('*')
    .eq('incident_id', incidentId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return messages as IncidentMessage[];
}

export async function getDocuments(incidentId: string) {
  const { data: docs, error } = await supabase
    .from('incident_documents')
    .select('*')
    .eq('incident_id', incidentId)
    .order('priority', { ascending: true });
  if (error) throw error;
  return docs as IncidentDocument[];
}

export async function updateDocumentStatus(id: string, status: string, updates: Partial<IncidentDocument> = {}) {
  const { error } = await supabase
    .from('incident_documents')
    .update({ status, ...updates })
    .eq('id', id);
  if (error) throw error;
}

export async function initDocumentChecklist(
  incidentId: string, 
  incidentType: IncidentType,
  hashRateBaseline?: number,
  facilityId?: string
) {
  const docsToInsert: Partial<IncidentDocument>[] = [];

  if (incidentType === 'unknown') {
    // Base docs
    docsToInsert.push(
      { incident_id: incidentId, doc_type: 'incident_declaration', label: 'Incident Declaration', status: 'auto_collected', priority: 1, required_for_claim: true },
      { incident_id: incidentId, doc_type: 'btc_price', label: 'BTC Price at T+0', status: 'auto_collected', priority: 2, required_for_claim: true },
      { 
        incident_id: incidentId, 
        doc_type: 'hash_rate_history', 
        label: 'Hash rate baseline (90-day avg)', 
        status: hashRateBaseline ? 'auto_collected' : 'pending', 
        priority: 3, 
        source: hashRateBaseline ? 'equipment_inventory' : 'pool_api',
        required_for_claim: true,
        data: hashRateBaseline ? { 
          ths: hashRateBaseline, 
          source: 'Calculated from ASIC inventory entered at facility setup',
          note: 'Connect mining pool API key for live 90-day history'
        } : null,
        instructions: hashRateBaseline 
          ? null 
          : 'Provide your mining pool API key in Settings to auto-collect this.'
      },
      { incident_id: incidentId, doc_type: 'weather', label: 'Weather Data at T+0', status: 'auto_collected', priority: 5, required_for_claim: true },
      { incident_id: incidentId, doc_type: 'sov', label: 'Schedule of Values (SOV)', status: 'missing', priority: 6, instructions: 'Upload latest equipment SOV: model, serial number, quantity, and purchase price.', required_for_claim: true },
      { incident_id: incidentId, doc_type: 'photos', label: 'Initial Incident Photos', status: 'missing', priority: 7, instructions: 'Upload photos showing affected area and equipment', required_for_claim: true },
      { incident_id: incidentId, doc_type: 'utility_statements', label: 'Utility Statements (12 mo)', status: 'missing', priority: 8, instructions: 'Upload past 12 months of utility bills', required_for_claim: true }
    );
  } else if (incidentType === 'fire') {
    docsToInsert.push(
      { incident_id: incidentId, doc_type: 'fire_report', label: 'Fire Department Report', status: 'missing', priority: 9, instructions: 'Upload official fire department incident report', required_for_claim: true }
    );
  } else if (incidentType === 'water') {
    docsToInsert.push(
      { incident_id: incidentId, doc_type: 'plumbing_report', label: 'Plumbing/Water Source Report', status: 'missing', priority: 9, instructions: 'Upload report identifying source of water', required_for_claim: true }
    );
  } else if (incidentType === 'power') {
    docsToInsert.push(
      { incident_id: incidentId, doc_type: 'utility_outage_report', label: 'Utility Outage Report', status: 'missing', priority: 9, instructions: 'Upload confirmation of outage from utility provider', required_for_claim: true }
    );
  }

  // Auto-populate SOV if facilityId is provided
  if (facilityId) {
    const { data: equipment } = await supabase
      .from('facility_equipment')
      .select('model, quantity, hash_rate_ths_per_unit, unit_value_usd')
      .eq('facility_id', facilityId);

    if (equipment && equipment.length > 0) {
      const totalValue = equipment.reduce((s, r) => s + r.quantity * r.unit_value_usd, 0);
      const totalAsics = equipment.reduce((s, r) => s + r.quantity, 0);
      const totalHashRate = equipment.reduce((s, r) => s + r.quantity * r.hash_rate_ths_per_unit, 0);

      const sovDoc = docsToInsert.find(d => d.doc_type === 'sov');
      if (sovDoc) {
        sovDoc.status = 'auto_collected';
        sovDoc.source = 'equipment_inventory';
        sovDoc.data = {
          line_items: equipment,
          total_units: totalAsics,
          total_value_usd: totalValue,
          total_hash_rate_ths: totalHashRate,
          generated_from: 'Setup Step 3 — ASIC inventory',
        };
        sovDoc.instructions = null;
      }
    }
  }

  if (docsToInsert.length > 0) {
    const { error } = await supabase.from('incident_documents').insert(docsToInsert);
    if (error) console.error("Error inserting docs:", error);
  }
}

export function subscribeToIncident(incidentId: string, callback: (payload: any) => void) {
  return supabase
    .channel(`incident-${incidentId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'incidents', filter: `id=eq.${incidentId}` }, callback)
    .subscribe();
}

export function subscribeToMessages(incidentId: string, callback: (payload: any) => void) {
  return supabase
    .channel(`messages-${incidentId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'incident_messages', filter: `incident_id=eq.${incidentId}` }, callback)
    .subscribe();
}

export function subscribeToDocuments(incidentId: string, callback: (payload: any) => void) {
  return supabase
    .channel(`documents-${incidentId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'incident_documents', filter: `incident_id=eq.${incidentId}` }, callback)
    .subscribe();
}

export function subscribeToMilestones(incidentId: string, callback: (payload: any) => void) {
  return supabase
    .channel(`milestones-${incidentId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'recovery_milestones', filter: `incident_id=eq.${incidentId}` }, callback)
    .subscribe();
}

export async function getMilestones(incidentId: string) {
  const { data: milestones, error } = await supabase
    .from('recovery_milestones')
    .select('*')
    .eq('incident_id', incidentId)
    .order('target_date', { ascending: true });
  if (error) throw error;
  return milestones as RecoveryMilestone[];
}

export async function createMilestone(data: Partial<RecoveryMilestone>) {
  const { data: milestone, error } = await supabase
    .from('recovery_milestones')
    .insert([data])
    .select()
    .single();
  if (error) throw error;
  return milestone as RecoveryMilestone;
}

export async function updateMilestone(id: string, data: Partial<RecoveryMilestone>) {
  const { data: milestone, error } = await supabase
    .from('recovery_milestones')
    .update(data)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return milestone as RecoveryMilestone;
}
