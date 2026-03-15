import { useState, useEffect } from 'react';
import { getIncident, getDocuments, subscribeToIncident, subscribeToDocuments, type Incident, type IncidentDocument } from '../lib/supabase';

function CoverageRow({ label, value }: { label: string; value: string }) {
  const styles: Record<string, { bg: string; text: string; dot: string }> = {
    applies:  { bg: 'bg-green-50',  text: 'text-green-800',  dot: 'bg-green-500'  },
    review:   { bg: 'bg-amber-50',  text: 'text-amber-800',  dot: 'bg-amber-400'  },
    excluded: { bg: 'bg-red-50',    text: 'text-red-800',    dot: 'bg-red-400'    },
    unknown:  { bg: 'bg-gray-50',   text: 'text-gray-500',   dot: 'bg-gray-300'   },
  };
  const s = styles[value] ?? styles.unknown;
  return (
    <div className={`flex items-center justify-between px-3 py-2 rounded-lg ${s.bg}`}>
      <span className={`text-sm ${s.text}`}>{label}</span>
      <div className="flex items-center gap-1.5">
        <div className={`w-2 h-2 rounded-full ${s.dot}`} />
        <span className={`text-xs font-medium ${s.text} capitalize`}>{value}</span>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl p-4 border ${accent ? 'bg-red-50 border-red-100' : 'bg-white border-gray-200'}`}>
      <div className="text-xs text-gray-400 uppercase tracking-wider mb-1">{label}</div>
      <div className={`text-2xl font-medium ${accent ? 'text-red-600' : 'text-gray-900'}`}>{value}</div>
      {sub && <div className={`text-xs mt-0.5 ${accent ? 'text-red-400' : 'text-gray-400'}`}>{sub}</div>}
    </div>
  );
}

export default function InsurerView() {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [docs, setDocs] = useState<IncidentDocument[]>([]);
  const [elapsedSecs, setElapsedSecs] = useState(0);
  const [loading, setLoading] = useState(true);

  const incidentId = new URLSearchParams(window.location.search).get('incident') ?? '';

  useEffect(() => {
    if (!incidentId) return;
    Promise.all([getIncident(incidentId), getDocuments(incidentId)]).then(([inc, d]) => {
      setIncident(inc);
      setDocs(d);
      setLoading(false);
    });

    const incSub = subscribeToIncident(incidentId, setIncident);
    const docSub = subscribeToDocuments(incidentId, (updated) =>
      setDocs((prev) => prev.map((d) => (d.doc_type === updated.doc_type ? updated : d)))
    );
    return () => { incSub.unsubscribe(); docSub.unsubscribe(); };
  }, [incidentId]);

  useEffect(() => {
    if (!incident?.declared_at) return;
    const declaredAt = new Date(incident.declared_at).getTime();
    const tick = setInterval(() => setElapsedSecs(Math.floor((Date.now() - declaredAt) / 1000)), 1000);
    return () => clearInterval(tick);
  }, [incident?.declared_at]);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (!incident) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400 text-sm">
      No incident found. Check the URL parameter.
    </div>
  );

  const biLoss = incident.bi_loss_per_hour_usd
    ? Math.round((incident.bi_loss_per_hour_usd * elapsedSecs) / 3600)
    : null;

  const biProjected = incident.bi_loss_per_hour_usd && incident.estimated_recovery_days_max
    ? Math.round(incident.bi_loss_per_hour_usd * 24 * ((incident.estimated_recovery_days_min! + incident.estimated_recovery_days_max!) / 2))
    : null;

  const docsDone = docs.filter((d) => ['auto_collected', 'uploaded'].includes(d.status)).length;
  const formatHHMM = (s: number) => `${Math.floor(s / 3600).toString().padStart(2, '0')}:${Math.floor((s % 3600) / 60).toString().padStart(2, '0')}`;

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto space-y-5">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
              <span className="text-xs font-medium text-red-600 uppercase tracking-wider">Live · Incident Active</span>
            </div>
            <h1 className="text-xl font-medium text-gray-900">{incident.facility_name}</h1>
            <p className="text-sm text-gray-400">{incident.facility_address} · Policy {incident.policy_number}</p>
          </div>
          <div className="text-right">
            <div className="font-mono text-lg text-gray-700">{formatHHMM(elapsedSecs)}</div>
            <div className="text-xs text-gray-400">elapsed</div>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-4 gap-3">
          <StatCard label="BI loss so far" value={biLoss ? `$${biLoss.toLocaleString()}` : '—'} sub="Accumulating" accent />
          <StatCard label="BI projected total" value={biProjected ? `$${biProjected.toLocaleString()}` : '—'} sub={`${incident.estimated_recovery_days_min}–${incident.estimated_recovery_days_max} day recovery`} />
          <StatCard label="Hash rate lost" value={`${incident.hash_rate_baseline_ths ?? '—'} TH/s`} sub="100% offline" />
          <StatCard label="BTC at declaration" value={incident.btc_price_usd ? `$${incident.btc_price_usd.toLocaleString()}` : '—'} sub="Claim valuation basis" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          {/* Coverage applicability */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <h2 className="text-sm font-medium text-gray-700 mb-3">
              Coverage applicability
              {incident.incident_type && (
                <span className="ml-2 text-xs font-normal text-gray-400 capitalize">
                  · {incident.incident_type} incident
                </span>
              )}
            </h2>
            <div className="space-y-2">
              <CoverageRow label="Property" value={incident.coverage_property} />
              <CoverageRow label="Equipment breakdown" value={incident.coverage_equipment_breakdown} />
              <CoverageRow label="Business interruption" value={incident.coverage_business_interruption} />
              <CoverageRow label="Flood" value={incident.coverage_flood} />
            </div>
            {incident.coverage_notes && (
              <div className="mt-3 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 text-xs text-amber-800">
                ⚠ {incident.coverage_notes}
              </div>
            )}
          </div>

          {/* Incident details */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <h2 className="text-sm font-medium text-gray-700 mb-3">Incident details</h2>
            <div className="space-y-2.5">
              {[
                ['Type', incident.incident_type ?? 'Determining...'],
                ['Affected area', incident.affected_area ?? 'Determining...'],
                ['ASICs affected', incident.asic_count_affected?.toString() ?? 'Determining...'],
                ['ASIC models', incident.asic_models?.join(', ') ?? '—'],
                ['Personnel safe', incident.personnel_safe == null ? '—' : incident.personnel_safe ? 'Confirmed' : 'Unconfirmed'],
                ['Access', incident.access_restricted ? 'Restricted (fire dept)' : 'Open'],
                ['Utilities', incident.utilities_shut_off ? 'Isolated' : 'Check status'],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-gray-400">{label}</span>
                  <span className="text-gray-900 font-medium text-right max-w-[60%]">{val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Documentation status */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium text-gray-700">Claim documentation</h2>
            <span className="text-xs text-gray-400">{docsDone}/{docs.length} collected</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {docs.map((doc) => (
              <div key={doc.doc_type} className="flex items-center gap-2.5 py-1.5">
                <div className={`w-2 h-2 rounded-full flex-shrink-0 ${
                  ['auto_collected', 'uploaded'].includes(doc.status) ? 'bg-green-500' :
                  doc.status === 'pending' ? 'bg-amber-400' : 'bg-red-400'
                }`} />
                <div>
                  <div className="text-xs text-gray-900">{doc.label}</div>
                  <div className="text-xs text-gray-400 capitalize">{doc.status.replace('_', ' ')} {doc.source ? `· ${doc.source}` : ''}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Auto-collected proof data */}
        {incident.bittensor_state && (
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <h2 className="text-sm font-medium text-gray-700 mb-3">
              Bittensor on-chain state
              <span className="ml-2 text-xs font-normal text-green-600">· Auto-captured at T+0</span>
            </h2>
            <pre className="text-xs text-gray-500 bg-gray-50 rounded-lg p-3 overflow-auto">
              {JSON.stringify(incident.bittensor_state, null, 2)}
            </pre>
          </div>
        )}

      </div>
    </div>
  );
}
