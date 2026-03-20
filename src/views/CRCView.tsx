import React, { useState, useEffect } from 'react';
import { Incident, RecoveryMilestone } from '../lib/types';
import { getIncident, subscribeToIncident, getMilestones, subscribeToMilestones, createMilestone, updateMilestone, supabase } from '../lib/supabase';
import { AlertTriangle, CheckSquare, ShieldAlert, Wrench, Plus, CheckCircle, Calendar, Activity } from 'lucide-react';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN ?? '';

const RESTORATION_MILESTONES = [
  { type: 'access_granted', label: 'Site access granted', capacity_pct: 0 },
  { type: 'mitigation_started', label: 'Mitigation work started', capacity_pct: 0 },
  { type: 'utilities_restored', label: 'Power / utilities restored', capacity_pct: 0 },
  { type: 'equipment_ordered', label: 'Replacement equipment ordered', capacity_pct: 0 },
  { type: 'partial_capacity', label: 'First ASICs back online', capacity_pct: 40 },
  { type: 'full_capacity', label: 'Full capacity restored', capacity_pct: 100 },
];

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
        <div className="relative w-full rounded-xl overflow-hidden border border-slate-700/60 bg-slate-950" style={{ height: 180 }}>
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

export default function CRCView() {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [milestones, setMilestones] = useState<RecoveryMilestone[]>([]);
  const incidentId = new URLSearchParams(window.location.search).get('incident');

  useEffect(() => {
    if (!incidentId) return;

    const loadData = async () => {
      try {
        const inc = await getIncident(incidentId);
        setIncident(inc);
        const ms = await getMilestones(incidentId);
        setMilestones(ms);
      } catch (e) {
        console.error(e);
      }
    };
    loadData();

    const subInc = subscribeToIncident(incidentId, (payload) => {
      setIncident(payload.new);
    });

    const subMs = subscribeToMilestones(incidentId, (payload) => {
      if (payload.eventType === 'INSERT') {
        setMilestones(prev => [...prev, payload.new as RecoveryMilestone].sort((a, b) => new Date(a.target_date).getTime() - new Date(b.target_date).getTime()));
      } else if (payload.eventType === 'UPDATE') {
        setMilestones(prev => prev.map(m => m.id === payload.new.id ? payload.new as RecoveryMilestone : m));
      }
    });

    return () => {
      subInc.unsubscribe();
      subMs.unsubscribe();
    };
  }, [incidentId]);

  const handleCompleteMilestone = async (type: string, capacityPct: number) => {
    try {
      const existing = milestones.find(m => m.milestone_type === type);
      if (existing) {
        await updateMilestone(existing.id, { completed_at: new Date().toISOString() });
      } else if (incidentId) {
        await supabase
          .from('recovery_milestones')
          .insert({
            incident_id: incidentId,
            milestone_type: type,
            completed_at: new Date().toISOString(),
            reported_by: 'crc',
          });
      }

      if (incidentId && capacityPct > 0) {
        await supabase
          .from('incidents')
          .update({ hash_rate_restored_pct: capacityPct })
          .eq('id', incidentId);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const getScopeOfWork = (type: string | null) => {
    switch (type) {
      case 'fire':
        return [
          "Secure facility and board-up",
          "Smoke and soot assessment on all ASIC units",
          "Air quality testing and clearance",
          "Structural integrity assessment",
          "Debris removal and disposal",
          "Decontamination of adjacent (non-burned) equipment",
          "HVAC system inspection and cleaning",
          "Electrical system safety check",
          "Reconstruction planning"
        ];
      case 'water':
        return [
          "Emergency water extraction",
          "Moisture mapping and thermal imaging",
          "Structural drying and dehumidification",
          "ASIC triage and corrosion prevention",
          "Anti-microbial application (mold prevention)",
          "Electrical system safety check",
          "Documentation of unsalvageable equipment"
        ];
      case 'power':
        return [
          "Electrical system inspection",
          "Transformer and switchgear assessment",
          "Arc flash hazard analysis",
          "Backup systems verification",
          "Documentation for equipment breakdown claim"
        ];
      case 'cooling':
        return [
          "Root cause analysis of cooling failure",
          "Temperature log documentation",
          "ASIC triage for thermal damage",
          "Repair scope development",
          "Preventive inspection of redundant systems"
        ];
      default:
        return ["Initial assessment pending incident type confirmation"];
    }
  };

  if (!incident) return <div className="p-8 text-center">Loading dispatch data...</div>;

  const scopeOfWork = getScopeOfWork(incident.incident_type);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-300 font-sans selection:bg-cyan-500/30 relative overflow-hidden">
      {/* OpenClaw demo hint banner */}
      <div className="bg-teal-950/20 border-b border-teal-900/40 px-6 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs">⚡</span>
          <span className="text-xs text-teal-400 font-medium">
            OpenClaw integration demo — check off milestones below to update the insurer&apos;s BI calculation in real time
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
          <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
          Live
        </div>
      </div>

      {/* Background grid + glow */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 right-1/4 w-[500px] h-[500px] bg-blue-500/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-0 left-1/4 w-[600px] h-[600px] bg-red-500/10 blur-[130px] rounded-full" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:40px_40px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-20" />
      </div>

      {/* Header */}
      <header className="bg-slate-950/80 border-b border-slate-800 px-8 py-4 flex justify-between items-center sticky top-0 z-20 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-xl font-bold text-white tracking-tight">CRC Dispatch Dashboard</h1>
            <span className="px-2 py-0.5 bg-cyan-950/50 text-cyan-500 text-[10px] font-bold rounded-full border border-cyan-900/50 uppercase tracking-widest animate-pulse">Active Response</span>
          </div>
          <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">
            Facility: <strong className="text-slate-300">{incident.facility_name}</strong>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="bg-slate-900/60 border border-slate-800 px-4 py-2 rounded-xl backdrop-blur-sm">
            <div className="text-[9px] text-slate-600 uppercase tracking-widest font-bold mb-0.5">Incident Type</div>
            <div className="text-sm font-bold text-white capitalize">{incident.incident_type || 'Pending'}</div>
          </div>
        </div>
      </header>

      <main className="p-8 max-w-7xl mx-auto grid grid-cols-3 gap-8 relative z-10">
        {/* Left Column: Dispatch Details & Map */}
        <div className="col-span-1 space-y-6">
          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
            <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-500" />
              <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Site Status</h2>
            </div>
            <div className="p-6 space-y-6">
              {incident.access_restricted && (
                <div className="bg-red-950/30 border border-red-900/40 p-4 rounded-xl flex gap-3 items-start animate-pulse">
                  <ShieldAlert size={18} className="text-red-500 shrink-0 mt-0.5 shadow-[0_0_10px_rgba(239,68,68,0.5)]" />
                  <div>
                    <h3 className="text-red-400 font-bold text-[10px] uppercase tracking-widest">Access Restricted</h3>
                    <p className="text-red-300/60 text-[11px] mt-1 leading-relaxed">Do not enter facility until cleared by local authorities.</p>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Address</div>
                  <div className="text-sm font-medium text-slate-200">{incident.facility_address || 'Unknown'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Affected Area</div>
                  <div className="text-sm font-medium text-slate-200">{incident.affected_area || 'Unknown'}</div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Personnel</div>
                    <div className="text-[11px] font-bold">
                      {incident.personnel_safe === true ? <span className="text-green-500">SAFE/EVAC</span> : 
                       incident.personnel_safe === false ? <span className="text-red-500">AT RISK</span> : 'UNKNOWN'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Utilities</div>
                    <div className="text-[11px] font-bold">
                      {incident.utilities_shut_off === true ? <span className="text-amber-500">SHUT OFF</span> : 
                       incident.utilities_shut_off === false ? <span className="text-red-500">ACTIVE - DANGER</span> : 'UNKNOWN'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-slate-800">
                <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-2">Equipment at Risk</div>
                <div className="flex items-end gap-2 mb-1">
                    <div className="text-2xl font-bold text-white tracking-tight">{incident.asic_count_affected || 'Unknown'}</div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold pb-1">ASICs TOTAL</div>
                </div>
                <div className="text-[10px] text-cyan-600 font-mono uppercase tracking-tighter truncate">{incident.asic_models?.join(' · ') || 'No model data'}</div>
              </div>
            </div>
          </div>

          <FacilityMap incident={incident} />

          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
            <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex items-center gap-2">
              <ShieldAlert size={16} className="text-cyan-500" />
              <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Insurance Context</h2>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Broker</div>
                <div className="text-sm font-medium text-slate-200">Alera Group</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Policy Number</div>
                <div className="text-sm font-mono text-cyan-500/80 font-bold">{incident.policy_number}</div>
              </div>
              <div className="bg-cyan-950/20 border border-cyan-900/30 p-4 rounded-xl mt-4">
                <h3 className="text-cyan-400 font-bold text-[10px] uppercase tracking-widest mb-2 flex items-center gap-1.5 leading-none">
                    <AlertTriangle size={10} /> BI Mitigation Priority
                </h3>
                <p className="text-cyan-300/60 text-[11px] leading-relaxed">
                  This facility is losing <strong className="text-white">${incident.bi_loss_per_hour_usd?.toLocaleString(undefined, {maximumFractionDigits:0})}/hr</strong> in Business Interruption. Document all restoration milestones immediately to support the BI claim.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Center Column: Restoration Progress */}
        <div className="col-span-2 space-y-6">
          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
            <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Activity size={16} className="text-cyan-400" />
                <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Recommended Scope of Work</h2>
              </div>
              <span className="text-[9px] font-bold text-slate-500 bg-slate-800/50 border border-slate-700/50 px-2.5 py-1 rounded-full uppercase tracking-tighter">
                AI Generated · {incident.incident_type || 'unknown'}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5 mb-3 px-6 pt-2">Auto-generated from incident type. Check off items as your crew completes them — the insurer dashboard updates in real time.</div>
            <div className="p-6">
              <div className="grid grid-cols-2 gap-4">
                {scopeOfWork.map((item, idx) => (
                  <div key={idx} className="flex gap-4 p-4 rounded-xl border border-slate-800 bg-slate-950/40 group hover:border-slate-700 transition-all">
                    <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-cyan-500 shrink-0 group-hover:scale-110 transition-transform">
                      <CheckCircle size={16} />
                    </div>
                    <div>
                      <div className="text-[11px] font-bold text-slate-200 uppercase tracking-wide mb-1">{item}</div>
                      <div className="text-[9px] text-slate-600 font-bold uppercase tracking-widest">Priority Task</div>
                    </div>
                  </div>
                ))}
              </div>
              
              <div className="mt-8 p-4 border border-dashed border-slate-800 rounded-xl text-center bg-slate-950/20">
                <p className="text-slate-500 text-[10px] font-bold uppercase tracking-widest">Additional scope items pending adjuster assessment</p>
              </div>
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-700/50 backdrop-blur-md rounded-xl shadow-lg overflow-hidden">
            <div className="bg-slate-800/30 border-b border-slate-800 px-6 py-4 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Calendar size={16} className="text-cyan-400" />
                <h2 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Recovery Milestones</h2>
              </div>
              <span className="text-xs text-slate-400">
                {milestones.filter(m => m.completed_at).length}/{RESTORATION_MILESTONES.length} complete
              </span>
            </div>
            <div className="p-6">
              <div className="space-y-0">
                {RESTORATION_MILESTONES.map((template) => {
                  const existing = milestones.find(m => m.milestone_type === template.type);
                  const isComplete = !!existing?.completed_at;

                  return (
                    <div
                      key={template.type}
                      className="flex items-center gap-3 py-3 border-b border-slate-800/70 last:border-0"
                    >
                      <button
                        onClick={() => !isComplete && handleCompleteMilestone(template.type, template.capacity_pct)}
                        className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                          isComplete
                            ? 'bg-green-500 border-green-500'
                            : 'border-slate-600 hover:border-green-400'
                        }`}
                      >
                        {isComplete && (
                          <svg className="w-3 h-3 text-white" viewBox="0 0 12 12" fill="none">
                            <polyline points="2,6 5,9 10,3" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </button>

                      <div className="flex-1">
                        <div className={`text-sm font-medium ${isComplete ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
                          {template.label}
                        </div>
                        {isComplete && existing?.completed_at && (
                          <div className="text-xs text-slate-500">
                            Completed {new Date(existing.completed_at).toLocaleTimeString()}
                            {template.capacity_pct > 0 && (
                              <span className="ml-2 text-green-400 font-medium">
                                +{template.capacity_pct}% capacity
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 bg-cyan-950/20 border border-cyan-900/40 rounded-xl px-3 py-2">
                <div className="text-xs text-cyan-400">
                  Checking off milestones updates the BI calculation in the insurer dashboard in real time.
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
