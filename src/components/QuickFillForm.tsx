import { useState } from 'react';
import { updateIncident, initDocumentChecklist, supabase } from '../lib/supabase';
import { calculateBI } from '../lib/data';
import type { Incident } from '../lib/types';

interface QuickFillFormProps {
  incident: Incident;
  facilityId: string;
  hashRateBaseline: number;
  onComplete: (fields: Partial<Incident>) => void;
}

const INCIDENT_TYPES = [
  { value: 'fire',      label: 'Fire / Smoke',       icon: '🔥' },
  { value: 'water',     label: 'Water / Flood',       icon: '💧' },
  { value: 'power',     label: 'Power Outage',        icon: '⚡' },
  { value: 'cooling',   label: 'Cooling Failure',     icon: '🌡️' },
  { value: 'equipment', label: 'Equipment Failure',   icon: '⚙️' },
];

// Coverage mapping rules
const COVERAGE_MAP: Record<string, Partial<Incident>> = {
  fire:      { coverage_property: 'applies', coverage_equipment_breakdown: 'review',   coverage_business_interruption: 'applies', coverage_flood: 'excluded' },
  water:     { coverage_property: 'applies', coverage_equipment_breakdown: 'review',   coverage_business_interruption: 'applies', coverage_flood: 'excluded' },
  power:     { coverage_property: 'review',  coverage_equipment_breakdown: 'applies',  coverage_business_interruption: 'applies', coverage_flood: 'unknown'  },
  cooling:   { coverage_property: 'review',  coverage_equipment_breakdown: 'applies',  coverage_business_interruption: 'applies', coverage_flood: 'unknown'  },
  equipment: { coverage_property: 'review',  coverage_equipment_breakdown: 'applies',  coverage_business_interruption: 'applies', coverage_flood: 'unknown'  },
};

// Yes/No toggle
function YesNo({ label, value, onChange, showIf = true }: {
  label: string;
  value: boolean | null;
  onChange: (v: boolean) => void;
  showIf?: boolean;
}) {
  if (!showIf) return null;
  return (
    <div className="flex items-center justify-between py-2 border-b border-slate-800/60 last:border-0">
      <span className="text-xs text-slate-400">{label}</span>
      <div className="flex gap-1.5">
        {([true, false] as const).map((v) => (
          <button
            key={String(v)}
            onClick={() => onChange(v)}
            className={`px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border transition-all ${
              value === v
                ? v
                  ? 'bg-green-950/60 border-green-700 text-green-400'
                  : 'bg-red-950/60 border-red-800 text-red-400'
                : 'bg-slate-900 border-slate-700 text-slate-500 hover:border-slate-600 hover:text-slate-400'
            }`}
          >
            {v ? 'Yes' : 'No'}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function QuickFillForm({
  incident,
  facilityId,
  hashRateBaseline,
  onComplete,
}: QuickFillFormProps) {
  const [incidentType, setIncidentType] = useState(incident.incident_type ?? '');
  const [affectedArea, setAffectedArea]   = useState(incident.affected_area ?? '');
  const [asicCount, setAsicCount]         = useState(incident.asic_count_affected?.toString() ?? '');
  const [personnelSafe, setPersonnelSafe]           = useState<boolean | null>(incident.personnel_safe ?? null);
  const [fireDeptCalled, setFireDeptCalled]         = useState<boolean | null>(incident.fire_dept_called ?? null);
  const [fireSuppression, setFireSuppression]       = useState<boolean | null>(incident.fire_suppression_activated ?? null);
  const [utilitiesOff, setUtilitiesOff]             = useState<boolean | null>(incident.utilities_shut_off ?? null);
  const [accessRestricted, setAccessRestricted]     = useState<boolean | null>(incident.access_restricted ?? null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved]   = useState(false);

  const isFireWater = ['fire', 'water'].includes(incidentType);

  const handleSubmit = async () => {
    if (!incidentType) return;
    setSaving(true);
    try {
      const bi       = calculateBI(hashRateBaseline, incident.btc_price_usd ?? 67000, incidentType, 800);
      const coverage = COVERAGE_MAP[incidentType] ?? {};

      const fields: Partial<Incident> = {
        incident_type: incidentType as Incident['incident_type'],
        affected_area:              affectedArea  || null,
        asic_count_affected:        asicCount ? parseInt(asicCount) : null,
        personnel_safe:             personnelSafe  ?? undefined,
        fire_dept_called:           fireDeptCalled ?? undefined,
        fire_suppression_activated: fireSuppression ?? undefined,
        utilities_shut_off:         utilitiesOff   ?? undefined,
        access_restricted:          accessRestricted ?? undefined,
        bi_loss_per_hour_usd:       bi.bi_loss_per_hour_usd,

        ...coverage,
      };

      await updateIncident(incident.id, fields);
      await initDocumentChecklist(incident.id, incidentType, hashRateBaseline, facilityId);
      onComplete(fields);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  // If already submitted and data exists, show a compact summary instead of the full form
  const isAlreadyFilled = !!incident.incident_type && incident.incident_type !== 'unknown' && !saving;

  return (
    <div>
      {/* Incident type — compact pill row */}
      <div className="mb-4">
        <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-2">
          Incident type
        </div>
        <div className="flex flex-wrap gap-2">
          {INCIDENT_TYPES.map((t) => (
            <button
              key={t.value}
              onClick={() => setIncidentType(t.value)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                incidentType === t.value
                  ? 'border-cyan-500 bg-cyan-950/40 text-cyan-300'
                  : 'border-slate-700 bg-slate-800/40 text-slate-400 hover:border-slate-600 hover:text-slate-300'
              }`}
            >
              <span style={{ fontSize: 12 }}>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Affected area + ASIC count — side by side */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div>
          <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-1.5">
            Affected area
          </div>
          <input
            value={affectedArea}
            onChange={(e) => setAffectedArea(e.target.value)}
            placeholder="e.g. Container Row A"
            className="w-full text-sm border border-slate-700 rounded-lg px-3 py-2 bg-slate-950 text-slate-200 placeholder-slate-600 outline-none focus:border-cyan-500 transition-colors"
          />
        </div>
        <div>
          <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-1.5">
            ASICs affected
          </div>
          <input
            type="number"
            value={asicCount}
            onChange={(e) => setAsicCount(e.target.value)}
            placeholder="e.g. 40"
            className="w-full text-sm border border-slate-700 rounded-lg px-3 py-2 bg-slate-950 text-slate-200 placeholder-slate-600 outline-none focus:border-cyan-500 transition-colors"
          />
        </div>
      </div>

      {/* Yes/No toggles — compact list */}
      <div className="mb-4">
        <YesNo label="All personnel safe & accounted for?" value={personnelSafe}   onChange={setPersonnelSafe} />
        <YesNo label="Fire department called?"             value={fireDeptCalled}  onChange={setFireDeptCalled}  showIf={isFireWater} />
        <YesNo label="Fire suppression activated?"         value={fireSuppression} onChange={setFireSuppression} showIf={incidentType === 'fire'} />
        <YesNo label="Utilities isolated (power/water)?"  value={utilitiesOff}    onChange={setUtilitiesOff} />
        <YesNo label="Facility access restricted?"         value={accessRestricted} onChange={setAccessRestricted} />
      </div>

      {/* Submit */}
      <button
        onClick={handleSubmit}
        disabled={!incidentType || saving}
        className={`w-full py-2.5 rounded-xl text-xs font-bold uppercase tracking-widest border transition-all ${
          saved
            ? 'bg-green-950/40 border-green-700 text-green-400'
            : 'bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:border-slate-700 disabled:text-slate-500 text-white border-cyan-500'
        }`}
      >
        {saved ? '✓ Saved — dashboards updated' : saving ? 'Saving...' : 'Submit & generate coverage mapping →'}
      </button>
    </div>
  );
}