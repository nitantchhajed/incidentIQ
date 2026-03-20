import React, { useState, useEffect } from 'react';
import { Incident, IncidentDocument, RecoveryMilestone } from '../lib/types';
import { getIncident, getDocuments, getMilestones, createMilestone, updateMilestone, subscribeToIncident, subscribeToDocuments, subscribeToMilestones, supabase } from '../lib/supabase';
import { FNOLExport } from '../components/FNOLExport';
import { Activity, DollarSign, ShieldAlert, FileText, Clock, CheckCircle, Plus, Calendar, AlertTriangle } from 'lucide-react';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN ?? '';

function StatusDot({ status }: { status: string }) {
  const colors: Record<string, string> = {
    'auto_collected': 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]',
    'uploaded': 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]',
    'pending': 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]',
    'missing': 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]',
  };
  return <div className={`w-2 h-2 rounded-full flex-shrink-0 ${colors[status] ?? 'bg-slate-500'}`} />;
}

const COVERAGE_LINES = [
  { key: 'property',             label: 'Property' },
  { key: 'equipment_breakdown',  label: 'Equipment Breakdown' },
  { key: 'business_interruption',label: 'Business Interruption' },
  { key: 'flood',                label: 'Flood Exclusion' },
];

type Decision = 'approved' | 'flagged' | 'excluded' | 'pending';

interface CoverageDecision {
  coverage_line: string;
  decision: Decision;
  decided_by?: string;
  created_at?: string;
}

const CoverageDecisionRow: React.FC<{
  label: string;
  coverageKey: string;
  aiAssessment: string;
  decision?: CoverageDecision;
  onDecide: (key: string, d: Decision) => void | Promise<void>;
}> = ({
  label,
  coverageKey,
  aiAssessment,
  decision,
  onDecide,
}) => {
  const aiColor: Record<string, string> = {
    applies:  'text-green-400 bg-green-950/40 border-green-800/50',
    review:   'text-amber-400 bg-amber-950/40 border-amber-800/50',
    excluded: 'text-red-400 bg-red-950/40 border-red-800/50',
    unknown:  'text-slate-400 bg-slate-800/40 border-slate-700/50',
  };

  const decisionStyle: Record<Decision, string> = {
    approved: 'bg-green-600 border-green-500 text-white',
    flagged:  'bg-amber-600 border-amber-500 text-white',
    excluded: 'bg-red-700 border-red-600 text-white',
    pending:  'bg-slate-700 border-slate-600 text-slate-300',
  };

  return (
    <div className="flex items-center justify-between py-3 border-b border-slate-800 last:border-0">
      <div className="flex items-center gap-3">
        <span className="text-sm text-slate-200 font-medium w-44">{label}</span>
        <span className={`text-[9px] px-2 py-0.5 rounded border font-bold capitalize tracking-tight ${aiColor[aiAssessment] ?? aiColor.unknown}`}>
          AI: {aiAssessment}
        </span>
        {decision && decision.decision !== 'pending' && (
          <span className="text-[10px] text-slate-500 font-medium">
             · by {decision.decided_by ?? 'Adjuster'} · {new Date(decision.created_at || '').toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
          </span>
        )}
      </div>
      <div className="flex gap-1.5">
        {(['approved', 'flagged', 'excluded'] as Decision[]).map((d) => (
          <button
            key={d}
            onClick={() => onDecide(coverageKey, d)}
            className={`text-[9px] px-2.5 py-1.5 rounded-lg border font-bold transition-all uppercase tracking-widest ${
              decision?.decision === d
                ? decisionStyle[d]
                : 'bg-slate-900/40 border-slate-800 text-slate-500 hover:border-slate-600 hover:text-slate-300'
            }`}
          >
            {d === 'approved' ? '✓ Approve' : d === 'flagged' ? '⚑ Flag' : '✕ Exclude'}
          </button>
        ))}
      </div>
    </div>
  );
}

function FacilityMap({ incident }: { incident: Incident }) {
  const claimData = incident.claim_data || {};
  const lat = claimData.facility_lat as number | undefined;
  const lon = claimData.facility_lon as number | undefined;
  const address = (claimData.facility_address as string | undefined) || incident.facility_address || '';

  const hasCoords = typeof lat === 'number' && typeof lon === 'number' && !Number.isNaN(lat) && !Number.isNaN(lon);

  return (
    <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
      <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldAlert size={16} className="text-cyan-400" />
          <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Facility Location</h2>
        </div>
        {hasCoords && (
          <span className="text-[9px] text-slate-500 uppercase tracking-widest font-bold">
            {lat!.toFixed(3)}, {lon!.toFixed(3)}
          </span>
        )}
      </div>
      <div className="p-6 space-y-3">
        {address && (
          <div className="text-xs text-slate-400">
            {address}
          </div>
        )}
        <div className="relative w-full rounded-xl overflow-hidden border border-slate-700/60 bg-slate-950" style={{ height: 200 }}>
          {MAPBOX_TOKEN && hasCoords ? (
            <img
              src={
                `https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/` +
                `pin-l+e24b4a(${lon},${lat})/` +
                `${lon},${lat},13,0/640x320@2x` +
                `?access_token=${MAPBOX_TOKEN}&logo=false&attribution=false`
              }
              alt="Facility location map"
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-600 text-[11px]">
              <div className="w-8 h-8 rounded-full border border-slate-700 flex items-center justify-center">
                <span className="text-slate-500 text-lg">📍</span>
              </div>
              <div className="text-center leading-relaxed">
                Map preview unavailable<br />
                {MAPBOX_TOKEN ? 'Coordinates not captured on declaration.' : 'Add VITE_MAPBOX_TOKEN to .env to enable map.'}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function InsurerView() {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [docs, setDocs] = useState<IncidentDocument[]>([]);
  const [milestones, setMilestones] = useState<RecoveryMilestone[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [biLossAccum, setBiLossAccum] = useState(0);
  const [decisions, setDecisions] = useState<CoverageDecision[]>([]);
  const [showMilestoneForm, setShowMilestoneForm] = useState(false);
  const [newMilestone, setNewMilestone] = useState({ type: 'access_granted', target_date: '', notes: '' });

  const incidentId = new URLSearchParams(window.location.search).get('incident');

  useEffect(() => {
    if (!incidentId) return;

    const loadData = async () => {
      try {
        const inc = await getIncident(incidentId);
        setIncident(inc);
        const d = await getDocuments(incidentId);
        setDocs(d);
        const m = await getMilestones(incidentId);
        setMilestones(m);
      } catch (e) {
        console.error(e);
      }
    };
    loadData();

    const subInc = subscribeToIncident(incidentId, (payload) => {
      setIncident(payload.new);
    });
    const subDocs = subscribeToDocuments(incidentId, (payload) => {
      if (payload.eventType === 'INSERT') {
        setDocs(prev => [...prev, payload.new].sort((a, b) => a.priority - b.priority));
      } else if (payload.eventType === 'UPDATE') {
        setDocs(prev => prev.map(d => d.id === payload.new.id ? payload.new : d).sort((a, b) => a.priority - b.priority));
      }
    });
    const subMiles = subscribeToMilestones(incidentId, (payload) => {
      if (payload.eventType === 'INSERT') {
        setMilestones(prev => [...prev, payload.new as RecoveryMilestone].sort((a, b) => new Date(a.target_date || '').getTime() - new Date(b.target_date || '').getTime()));
      } else if (payload.eventType === 'UPDATE') {
        setMilestones(prev => prev.map(m => m.id === payload.new.id ? payload.new as RecoveryMilestone : m).sort((a, b) => new Date(a.target_date || '').getTime() - new Date(b.target_date || '').getTime()));
      }
    });

    supabase
      .from('coverage_decisions')
      .select()
      .eq('incident_id', incidentId)
      .then(({ data }) => setDecisions(data || []));

    const subDecisions = supabase
      .channel('coverage_decisions')
      .on('postgres_changes', {
        event: '*', schema: 'public',
        table: 'coverage_decisions',
        filter: `incident_id=eq.${incidentId}`,
      }, (payload) => {
        setDecisions(prev => {
          const existing = prev.findIndex(d => d.coverage_line === (payload.new as CoverageDecision).coverage_line);
          if (existing >= 0) {
            const updated = [...prev];
            updated[existing] = payload.new as CoverageDecision;
            return updated;
          }
          return [...prev, payload.new as CoverageDecision];
        });
      })
      .subscribe();

    return () => {
      subInc.unsubscribe();
      subDocs.unsubscribe();
      subMiles.unsubscribe();
      subDecisions.unsubscribe();
    };
  }, [incidentId]);

  useEffect(() => {
    let timer: any;
    if (incident) {
      timer = setInterval(() => {
        const now = new Date().getTime();
        const declared = new Date(incident.declared_at).getTime();
        setElapsedSeconds(Math.floor((now - declared) / 1000));
        
        if (incident.bi_loss_per_hour_usd) {
          const hours = (now - declared) / (1000 * 60 * 60);
          setBiLossAccum(hours * incident.bi_loss_per_hour_usd);
        }
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [incident]);

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleAddMilestone = async () => {
    if (!incidentId || !newMilestone.target_date) return;
    setIsSubmitting(true);
    try {
      await createMilestone({
        incident_id: incidentId,
        milestone_type: newMilestone.type,
        target_date: newMilestone.target_date,
        notes: newMilestone.notes,
        reported_by: 'adjuster'
      });
      setShowMilestoneForm(false);
      setNewMilestone({ type: 'access_granted', target_date: '', notes: '' });
    } catch (e) {
      console.error(e);
      alert('Failed to add milestone. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCompleteMilestone = async (id: string) => {
    try {
      await updateMilestone(id, { completed_at: new Date().toISOString() });
    } catch (e) {
      console.error(e);
    }
  };

  const handleDecide = async (coverageKey: string, decision: Decision) => {
    if (!incidentId) return;
    const existing = decisions.find(d => d.coverage_line === coverageKey);
    if (existing) {
      await supabase
        .from('coverage_decisions')
        .update({ decision, decided_by: 'Alera Adjuster', created_at: new Date().toISOString() })
        .eq('incident_id', incidentId)
        .eq('coverage_line', coverageKey);
    } else {
      await supabase
        .from('coverage_decisions')
        .insert({
          incident_id: incidentId,
          coverage_line: coverageKey,
          decision,
          decided_by: 'Alera Adjuster',
        });
    }
  };

  if (!incident) return <div className="p-8 text-center">Loading incident data...</div>;

  const completedMilestonesCount = milestones.filter(m => m.completed_at).length;
  const capacityRestoredPct = incident?.hash_rate_restored_pct ?? 0;
  const biReduction = capacityRestoredPct > 0 ? capacityRestoredPct : completedMilestonesCount * 5;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-300 font-sans selection:bg-cyan-500/30 relative overflow-hidden">
      {/* OpenClaw demo hint banner */}
      <div className="bg-violet-950/20 border-b border-violet-900/40 px-6 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs">⚡</span>
          <span className="text-xs text-violet-400 font-medium">
            OpenClaw integration demo — watch this dashboard update in real time as the operator fills the triage form
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
          <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
          Live
        </div>
      </div>

      {/* Background grid + glow */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-red-500/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-0 right-1/4 w-[600px] h-[600px] bg-cyan-500/10 blur-[130px] rounded-full" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:40px_40px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-20" />
      </div>

      {/* Header */}
      <header className="bg-slate-950/80 border-b border-slate-800 px-8 py-4 flex justify-between items-center sticky top-0 z-20 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-xl font-bold text-white tracking-tight">Alera Group Adjuster Dashboard</h1>
            <span className="px-2 py-0.5 bg-red-950/50 text-red-500 text-[10px] font-bold rounded-full border border-red-900/50 uppercase tracking-widest animate-pulse">Live Incident</span>
          </div>
          <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold flex gap-4">
            <span>Facility: <strong className="text-slate-300">{incident.facility_name}</strong></span>
            <span className="text-slate-700">|</span>
            <span>Policy: <strong className="text-slate-300">{incident.policy_number}</strong></span>
          </div>
        </div>
        <div className="flex items-center gap-8">
          <div className="text-right">
            <div className="text-[9px] text-slate-600 uppercase tracking-widest font-bold mb-1">Time Since Declaration</div>
            <div className="text-xl font-mono text-slate-300 drop-shadow-[0_0_10px_rgba(255,255,255,0.1)]">{formatTime(elapsedSeconds)}</div>
          </div>
          <FNOLExport
            incident={incident}
            docs={docs}
            milestones={milestones}
            buttonLabel="Export FNOL PDF"
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-4 py-2.5 rounded-lg text-xs font-bold transition-all shadow-lg active:scale-95"
          />
        </div>
      </header>

      <main className="p-8 max-w-7xl mx-auto space-y-6 relative z-10">
        {/* Stats Row */}
        <div className="grid grid-cols-4 gap-6">
          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md p-6 rounded-xl shadow-lg relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <Activity size={40} className="text-red-500" />
            </div>
            <div className="flex items-center gap-2 text-slate-500 mb-2">
              <Activity size={14} className="text-red-400" />
              <h3 className="text-[10px] font-bold uppercase tracking-widest">BI Loss (Live)</h3>
            </div>
            <div className="text-[10px] text-red-400/70 mt-0.5">Accumulating since incident declaration · based on hash rate baseline</div>
            <div className="text-3xl font-bold text-red-100 drop-shadow-[0_0_15px_rgba(239,68,68,0.3)] tracking-tight font-mono tabular-nums">
              ${biLossAccum.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}
            </div>
          </div>
          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md p-6 rounded-xl shadow-lg">
            <div className="flex items-center gap-2 text-slate-500 mb-2">
              <DollarSign size={14} className="text-cyan-400" />
              <h3 className="text-[10px] font-bold uppercase tracking-widest">Projected Total BI</h3>
            </div>
            <div className="text-2xl font-bold text-white tracking-tight">
              ${((incident.bi_loss_per_hour_usd || 0) * 24 * (incident.estimated_recovery_days_min || 0) * (1 - biReduction/100)).toLocaleString(undefined, {maximumFractionDigits: 0})} - 
              ${((incident.bi_loss_per_hour_usd || 0) * 24 * (incident.estimated_recovery_days_max || 0) * (1 - biReduction/100)).toLocaleString(undefined, {maximumFractionDigits: 0})}
            </div>
            <div className="text-[10px] text-slate-500 mt-2 font-medium">
              EST: {incident.estimated_recovery_days_min}-{incident.estimated_recovery_days_max} DAYS
              {biReduction > 0 && <span className="text-green-400 ml-1">(-{biReduction}% MILESTONES)</span>}
            </div>
          </div>
          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md p-6 rounded-xl shadow-lg">
            <div className="flex items-center gap-2 text-slate-500 mb-2">
              <ShieldAlert size={14} className="text-amber-400" />
              <h3 className="text-[10px] font-bold uppercase tracking-widest">Hash Rate Lost</h3>
            </div>
            <div className="text-3xl font-bold text-white tracking-tight">
              {incident.hash_rate_baseline_ths} <span className="text-sm font-normal text-slate-500 uppercase">TH/s</span>
            </div>
          </div>
          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md p-6 rounded-xl shadow-lg">
            <div className="flex items-center gap-2 text-slate-500 mb-2">
              <DollarSign size={14} className="text-cyan-400" />
              <h3 className="text-[10px] font-bold uppercase tracking-widest">BTC Price (Locked)</h3>
            </div>
            <div className="text-3xl font-bold text-white tracking-tight">
              ${incident.btc_price_usd?.toLocaleString()}
            </div>
            <div className="text-[10px] text-cyan-500 font-bold mt-2 uppercase tracking-tight flex items-center gap-1">
              <CheckCircle size={10} /> Claim Basis Locked
            </div>
          </div>
        </div>

        {/* Capacity restoration bar */}
        {incident && (
          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl p-6 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Capacity restoration</span>
              <span className="text-sm font-bold text-slate-200">
                {incident.hash_rate_restored_pct ?? 0}%
              </span>
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Updated by CRC as restoration milestones are completed. BI rate adjusts automatically.</div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-1000"
                style={{
                  width: `${incident.hash_rate_restored_pct ?? 0}%`,
                  background: (incident.hash_rate_restored_pct ?? 0) >= 100
                    ? '#22c55e'
                    : (incident.hash_rate_restored_pct ?? 0) >= 40
                    ? '#f59e0b'
                    : '#ef4444',
                }}
              />
            </div>
            <div className="flex justify-between mt-2 text-[10px] text-slate-500 uppercase tracking-widest font-semibold">
              <span>Incident declared</span>
              <span>Partial capacity</span>
              <span>Fully restored</span>
            </div>
            {incident.hash_rate_restored_pct != null && incident.hash_rate_restored_pct > 0 && (
              <div className="mt-4 bg-green-950/30 border border-green-900/50 rounded-xl px-4 py-3">
                <div className="text-xs text-green-400">
                  BI loss reduced by {incident.hash_rate_restored_pct}% — capacity partially restored.
                  Remaining BI rate: $
                  {Math.round((incident.bi_loss_per_hour_usd ?? 0) * (1 - (incident.hash_rate_restored_pct ?? 0) / 100)).toLocaleString()}/hr
                </div>
              </div>
            )}
            <div className="flex items-center gap-1.5 mt-3 bg-cyan-950/20 border border-cyan-900/40 rounded-xl px-3 py-2">
              <span className="text-xs">⚡</span>
              <span className="text-xs text-cyan-400">
                OpenClaw monitoring for secondary incidents during restoration
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-6">
          {/* Left Column: Details, Map & Coverage */}
          <div className="col-span-2 space-y-6">
            <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
              <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex items-center gap-2">
                <FileText size={16} className="text-cyan-400" />
                <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Incident Details</h2>
              </div>
              <div className="p-6 grid grid-cols-2 gap-y-6 gap-x-8">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Incident Type</div>
                  <div className="text-sm font-medium text-slate-200 capitalize">{incident.incident_type || 'Unknown'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Affected Area</div>
                  <div className="text-sm font-medium text-slate-200">{incident.affected_area || 'Unknown'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">ASICs Affected</div>
                  <div className="text-sm font-medium text-slate-200">{incident.asic_count_affected || 'Unknown'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">ASIC Models</div>
                  <div className="text-sm font-medium text-slate-200">{incident.asic_models?.join(', ') || 'Unknown'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Personnel Status</div>
                  <div className="text-sm font-medium">
                    {incident.personnel_safe === true ? <span className="text-green-400">Safe</span> : 
                     incident.personnel_safe === false ? <span className="text-red-400 uppercase font-bold text-[10px]">At Risk / Unknown</span> : 'Unknown'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Site Access</div>
                  <div className="text-sm font-medium">
                    {incident.access_restricted === true ? <span className="text-red-400 uppercase font-bold text-[10px]">Restricted</span> : 
                     incident.access_restricted === false ? <span className="text-green-400">Clear</span> : 'Unknown'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Utilities</div>
                  <div className="text-sm font-medium text-slate-200">
                    {incident.utilities_shut_off === true ? 'Shut Off' : 
                     incident.utilities_shut_off === false ? 'Active' : 'Unknown'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Fire Suppression</div>
                  <div className="text-sm font-medium text-slate-200">
                    {incident.fire_suppression_activated === true ? 'Activated' : 
                     incident.fire_suppression_activated === false ? 'Not Activated' : 'Unknown'}
                  </div>
                </div>
              </div>
            </div>

            <FacilityMap incident={incident} />

            <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
              <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <Calendar size={16} className="text-cyan-400" />
                  <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Recovery Milestones</h2>
                </div>
                <button 
                  onClick={() => setShowMilestoneForm(!showMilestoneForm)}
                  className="text-[10px] text-cyan-500 hover:text-cyan-400 font-bold uppercase tracking-widest flex items-center gap-1.5 bg-cyan-950/20 border border-cyan-900/30 px-3 py-1.5 rounded-lg transition-all"
                >
                  <Plus size={14} /> Add Milestone
                </button>
              </div>
              <div className="p-6">
                {showMilestoneForm && (
                  <div className="mb-6 p-4 bg-slate-950/50 border border-slate-800 rounded-xl">
                    <div className="grid grid-cols-2 gap-4 mb-4">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Milestone Type</label>
                        <select 
                          value={newMilestone.type}
                          onChange={e => setNewMilestone({...newMilestone, type: e.target.value})}
                          className="w-full bg-slate-900 border border-slate-700 text-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-cyan-500/50 transition-all"
                        >
                          <option value="access_granted">Access Granted</option>
                          <option value="mitigation_started">Mitigation Started</option>
                          <option value="equipment_ordered">Equipment Ordered</option>
                          <option value="power_restored">Power Restored</option>
                          <option value="partial_capacity">Partial Capacity Restored</option>
                          <option value="full_capacity">Full Capacity Restored</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Target Date</label>
                        <input 
                          type="date" 
                          value={newMilestone.target_date}
                          onChange={e => setNewMilestone({...newMilestone, target_date: e.target.value})}
                          className="w-full bg-slate-900 border border-slate-700 text-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-cyan-500/50 transition-all [color-scheme:dark]"
                        />
                      </div>
                    </div>
                    <div className="mb-4">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Notes</label>
                      <input 
                        type="text" 
                        value={newMilestone.notes}
                        onChange={e => setNewMilestone({...newMilestone, notes: e.target.value})}
                        className="w-full bg-slate-900 border border-slate-700 text-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-cyan-500/50 transition-all placeholder:text-slate-600"
                        placeholder="Optional details..."
                      />
                    </div>
                    <div className="flex justify-end gap-3">
                      <button onClick={() => setShowMilestoneForm(false)} className="px-4 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest hover:text-slate-200 transition-colors" disabled={isSubmitting}>Cancel</button>
                      <button onClick={handleAddMilestone} disabled={isSubmitting || !newMilestone.target_date} className="px-5 py-2 text-[10px] font-bold bg-cyan-600 text-white uppercase tracking-widest rounded-lg hover:bg-cyan-500 transition-all shadow-lg shadow-cyan-900/20 disabled:opacity-50">
                        {isSubmitting ? 'SAVING...' : 'SAVE MILESTONE'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-4 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-slate-800 before:to-transparent">
                  {milestones.length === 0 ? (
                    <div className="text-center text-slate-600 text-[11px] py-4 uppercase font-bold tracking-widest">No milestones tracked yet</div>
                  ) : milestones.map((milestone, idx) => (
                    <div key={milestone.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                      <div className={`flex items-center justify-center w-10 h-10 rounded-full border-4 border-slate-950 shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 shadow-lg ${milestone.completed_at ? 'bg-green-500 shadow-green-900/20' : 'bg-slate-800 border-slate-900'}`}>
                        {milestone.completed_at ? <CheckCircle size={16} className="text-white" /> : <Calendar size={16} className="text-slate-500" />}
                      </div>
                      <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] bg-slate-900/40 border border-slate-800 p-4 rounded-xl shadow-sm backdrop-blur-sm group-hover:border-slate-700 transition-colors">
                        <div className="flex items-center justify-between mb-1">
                          <div className="text-[11px] font-bold text-slate-200 uppercase tracking-widest capitalize">{milestone.milestone_type.replace('_', ' ')}</div>
                          <div className="text-[10px] font-mono text-slate-500">{milestone.target_date}</div>
                        </div>
                        {milestone.notes && <div className="text-xs text-slate-400 mb-3 leading-relaxed">{milestone.notes}</div>}
                        {!milestone.completed_at ? (
                          <button 
                            onClick={() => handleCompleteMilestone(milestone.id)}
                            className="text-[9px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg border border-slate-700 font-bold uppercase tracking-widest transition-all"
                          >
                            Mark Completed
                          </button>
                        ) : (
                          <div className="text-[9px] text-green-500 font-bold uppercase tracking-widest flex items-center gap-1.5">
                            <CheckCircle size={10} /> Completed {new Date(milestone.completed_at).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
              <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex items-center gap-2">
                <AlertTriangle size={16} className="text-purple-400" />
                <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Coverage Applicability (AI)</h2>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 px-6 pt-2">AI-assessed coverage applicability based on incident type. Adjuster can approve, flag, or exclude each line.</div>
              <div className="p-6">
                <div className="flex flex-col gap-0">
                  {COVERAGE_LINES.map(line => (
                    <CoverageDecisionRow
                      key={line.key}
                      label={line.label}
                      coverageKey={line.key}
                      aiAssessment={incident?.[`coverage_${line.key}` as keyof Incident] as string ?? 'unknown'}
                      decision={decisions.find(d => d.coverage_line === line.key)}
                      onDecide={handleDecide}
                    />
                  ))}
                </div>
                {incident.coverage_notes && (
                  <div className="mt-6 p-4 bg-amber-950/20 border border-amber-900/30 rounded-xl text-amber-200 text-xs leading-relaxed">
                    <strong className="text-amber-500 uppercase tracking-tighter text-[10px] mr-2">ADJUSTER NOTE:</strong> {incident.coverage_notes}
                  </div>
                )}
              </div>
            </div>
            
            {incident.bittensor_state && (
              <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
                <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex items-center gap-2">
                  <ShieldAlert size={16} className="text-cyan-400" />
                  <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Bittensor Network State (T+0)</h2>
                </div>
                <div className="p-6">
                  <pre className="bg-slate-950/80 border border-slate-800 text-cyan-500/80 p-5 rounded-xl text-[10px] overflow-x-auto font-mono leading-relaxed ring-1 ring-inset ring-white/5 shadow-inner">
                    {JSON.stringify(incident.bittensor_state, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Documents */}
          <div className="space-y-6">
            <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden sticky top-24">
              <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText size={16} className="text-cyan-400" />
                  <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Documentation</h2>
                </div>
                <span className="text-[10px] font-bold text-slate-500 bg-slate-800/50 border border-slate-700/50 px-2.5 py-1 rounded-full uppercase tracking-tighter">
                  {docs.filter(d => d.status === 'auto_collected' || d.status === 'uploaded').length} / {docs.length}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 px-6 pt-2">Auto-collected items were captured at the moment of declaration. Missing items require operator upload.</div>
              <div className="p-4 space-y-3 max-h-[calc(100vh-200px)] overflow-y-auto scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
                {docs.map(doc => (
                  <div key={doc.id} className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/40 flex gap-4 group hover:border-slate-700 transition-all">
                    <div className="mt-1">
                      <StatusDot status={doc.status} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[11px] font-bold text-slate-200 uppercase tracking-wide truncate">{doc.label}</div>
                      <div className="text-[9px] text-slate-600 font-bold uppercase tracking-widest mt-1 flex items-center gap-1.5">
                        {doc.status.replace('_', ' ')}
                        {doc.status === 'auto_collected' && <span className="text-cyan-600 text-[8px] border border-cyan-900/30 px-1 rounded">AUTO</span>}
                      </div>
                      {doc.status === 'uploaded' && doc.file_url && (
                        <a href={doc.file_url} target="_blank" rel="noreferrer" className="text-[10px] text-cyan-500 hover:text-cyan-400 font-bold uppercase tracking-widest mt-2 flex items-center gap-1 transition-colors">
                          <FileText size={10} /> View File
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
