import { useState, useEffect } from 'react';
import { getIncident, subscribeToIncident, type Incident } from '../lib/supabase';

const SCOPE_BY_TYPE: Record<string, string[]> = {
  fire: [
    'Emergency board-up and site security',
    'Smoke and soot assessment on all ASIC units and electrical panels',
    'Air quality testing — particulate and VOC levels',
    'Structural assessment of affected containers',
    'Debris removal and haul-away',
    'Decontamination of adjacent (non-burned) equipment',
    'HVAC/cooling system inspection',
    'Full electrical system inspection before any power restoration',
    'Reconstruction scope TBD after structural assessment',
  ],
  water: [
    'Emergency water extraction',
    'Moisture mapping — all affected surfaces and equipment',
    'Industrial drying equipment deployment',
    'ASIC triage — separate water-contacted from humidity-only units',
    'Corrosion assessment on circuit boards',
    'Mold prevention treatment',
    'Electrical inspection before power restoration',
    'Documentation of all water-contacted equipment for insurance',
  ],
  power: [
    'Electrical system inspection',
    'Transformer assessment and documentation',
    'Arc flash damage assessment on panels and circuits',
    'Testing of backup systems (UPS, generators)',
    'Documentation for equipment breakdown claim',
  ],
  cooling: [
    'Cooling system failure root cause analysis',
    'Temperature log documentation from ASIC management systems',
    'ASIC thermal damage triage',
    'Cooling system repair/replacement scope',
    'Preventive inspection of adjacent cooling units',
  ],
  unknown: ['Initial assessment and scope TBD'],
};

export default function CRCView() {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [loading, setLoading] = useState(true);

  const incidentId = new URLSearchParams(window.location.search).get('incident') ?? '';

  useEffect(() => {
    if (!incidentId) return;
    getIncident(incidentId).then((inc) => { setIncident(inc); setLoading(false); });
    const sub = subscribeToIncident(incidentId, setIncident);
    return () => { sub.unsubscribe(); };
  }, [incidentId]);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (!incident) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400 text-sm">
      No incident found.
    </div>
  );

  const scope = SCOPE_BY_TYPE[incident.incident_type ?? 'unknown'] ?? SCOPE_BY_TYPE.unknown;

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-2xl mx-auto space-y-4">

        <div className="flex items-center gap-2 mb-1">
          <div className="w-2 h-2 bg-teal-500 rounded-full animate-pulse" />
          <span className="text-xs font-medium text-teal-700 uppercase tracking-wider">CRC Dispatch · Live</span>
        </div>

        {/* Dispatch card */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5">
          <h1 className="text-lg font-medium text-gray-900 mb-0.5">{incident.facility_name}</h1>
          <p className="text-sm text-gray-400 mb-4">{incident.facility_address}</p>

          <div className="grid grid-cols-2 gap-2 mb-4">
            {[
              ['Incident type', incident.incident_type ?? 'Determining...'],
              ['Affected area', incident.affected_area ?? 'Determining...'],
              ['Access', incident.access_restricted ? '⚠ Restricted — check with fire dept' : 'Open'],
              ['Utilities', incident.utilities_shut_off ? 'Isolated' : '⚠ Verify before entry'],
              ['Personnel', incident.personnel_safe ? 'All evacuated' : '⚠ Unconfirmed'],
              ['Fire suppression', incident.fire_suppression_activated ? 'Activated (expect water)' : 'Not activated / N/A'],
            ].map(([label, val]) => (
              <div key={label} className="bg-gray-50 rounded-xl p-3">
                <div className="text-xs text-gray-400 mb-0.5">{label}</div>
                <div className="text-sm text-gray-900 font-medium">{val}</div>
              </div>
            ))}
          </div>

          {incident.access_restricted && (
            <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-3 text-sm text-red-700 mb-4">
              ⚠ Facility is under fire department control. Do not enter without authorization. Contact incident commander on-site.
            </div>
          )}
        </div>

        {/* Pre-filled scope */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5">
          <h2 className="text-sm font-medium text-gray-700 mb-3">
            Pre-filled scope of work
            <span className="ml-2 text-xs font-normal text-gray-400 capitalize">
              · {incident.incident_type ?? 'unknown'} incident
            </span>
          </h2>
          <div className="space-y-2">
            {scope.map((item, i) => (
              <div key={i} className="flex items-start gap-2.5">
                <div className="w-4 h-4 border border-gray-300 rounded mt-0.5 flex-shrink-0" />
                <span className="text-sm text-gray-700">{item}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-400 mt-4">
            This is a preliminary scope based on AI triage data. On-site assessment required before final scope and pricing.
          </p>
        </div>

        {/* Insurance context */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5">
          <h2 className="text-sm font-medium text-gray-700 mb-3">Insurance context</h2>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-400">Policy</span>
              <span className="text-gray-900">{incident.policy_number ?? '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Broker</span>
              <span className="text-gray-900">Alera Group</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">BI rate</span>
              <span className="text-gray-900">
                {incident.bi_loss_per_hour_usd ? `$${Math.round(incident.bi_loss_per_hour_usd).toLocaleString()}/hr` : '—'}
              </span>
            </div>
          </div>
          <div className="mt-3 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 text-xs text-blue-800">
            Document all work with timestamps. Every hour of restored capacity reduces the BI claim. Insurers will request detailed restoration milestones.
          </div>
        </div>

      </div>
    </div>
  );
}
