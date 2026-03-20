import React, { useState, useEffect, useRef } from 'react';
import { createIncident, updateIncident, saveMessage, getIncident, getMessages, getDocuments, initDocumentChecklist, subscribeToIncident, subscribeToMessages, subscribeToDocuments, updateDocumentStatus, supabase } from '../lib/supabase';
import { Incident, IncidentMessage, IncidentDocument, CoverageDecision } from '../lib/types';
import { captureDeclarationData, calculateBI, fetchPoolHashRateHistory } from '../lib/data';
import { sendTriageMessage, generateOpeningMessage } from '../lib/gemini';
import { Send, AlertTriangle, FileText, CheckCircle, Clock, Upload, Settings } from 'lucide-react';
import { FNOLExport } from '../components/FNOLExport';
import QuickFillForm from '../components/QuickFillForm';
import { OperatorProfile, FacilitySetup, clearSession } from './SetupFlow';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN ?? '';
const OPENCLAW_MONITORS = [
  { label: 'ASIC thermal alerts', active: true },
  { label: 'PDU power anomalies', active: true },
  { label: 'Cooling system status', active: true },
  { label: 'Hash rate deviation >5%', active: true },
  { label: 'Network connectivity', active: false },
];

function MiniBar({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="mt-1.5 h-1 bg-slate-800 rounded-full overflow-hidden">
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

function AlertIcon({ type }: { type: string }) {
  if (type === 'warning') return (
    <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-amber-950/50 border border-amber-800/50 text-amber-400 text-sm flex-shrink-0">!</div>
  );
  return (
    <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-green-950/50 border border-green-800/50 text-green-400 text-sm flex-shrink-0">✓</div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    'operational': 'bg-green-950/50 text-green-400 border border-green-800/50',
    'cooling issue': 'bg-amber-950/50 text-amber-400 border border-amber-800/50',
    'offline': 'bg-red-950/50 text-red-400 border border-red-800/50',
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${map[status] ?? 'bg-slate-800 text-slate-400 border border-slate-700'}`}>
      {status}
    </span>
  );
}

function StatusDot({ status }: { status: string }) {
  const colors: Record<string, string> = {
    'auto_collected': 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]',
    'uploaded': 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]',
    'pending': 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]',
    'missing': 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]',
  };
  return <div className={`w-2 h-2 rounded-full flex-shrink-0 ${colors[status] ?? 'bg-slate-500'}`} />;
}

function SiteDot({ status }: { status: string }) {
  const colors: Record<string, string> = {
    'operational': 'bg-green-500 shadow-[0_0_6px_rgba(34,197,94,0.5)]',
    'cooling issue': 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.4)]',
    'offline': 'bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.4)]',
  };
  return <div className={`w-2 h-2 rounded-full flex-shrink-0 mt-0.5 ${colors[status] ?? 'bg-slate-500'}`} />;
}

function SovViewer({ data }: { data: any }) {
  const [open, setOpen] = useState(false);
  if (!data?.line_items) return null;
  return (
    <div className="mt-2">
      <button
        onClick={() => setOpen(!open)}
        className="text-[10px] text-cyan-400 hover:text-cyan-300 transition-colors uppercase tracking-widest font-bold"
      >
        {open ? '▲ Hide SOV details' : '▼ View SOV details'}
      </button>
      {open && (
        <div className="mt-2 border border-slate-700/50 rounded-lg overflow-hidden bg-slate-950/50">
          <div className="bg-slate-800/50 px-3 py-2 grid grid-cols-4 gap-2 border-b border-slate-700/30">
            {['Model', 'Qty', 'TH/s', 'Value'].map(h => (
              <div key={h} className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">{h}</div>
            ))}
          </div>
          <div className="max-h-48 overflow-y-auto">
            {data.line_items.map((item: any, i: number) => (
              <div key={i} className="px-3 py-2 grid grid-cols-4 gap-2 border-b border-slate-800/50 last:border-0 text-[11px] text-slate-300">
                <div className="truncate">{item.model}</div>
                <div>{item.quantity}</div>
                <div>{item.hash_rate_ths_per_unit}</div>
                <div>${item.unit_value_usd?.toLocaleString()}</div>
              </div>
            ))}
          </div>
          <div className="px-3 py-2 border-t border-slate-700/50 bg-slate-800/30 grid grid-cols-4 gap-2 text-[11px] font-bold text-cyan-400">
            <div>Total</div>
            <div>{data.total_units}</div>
            <div>{data.total_hash_rate_ths?.toFixed(1)}</div>
            <div>${data.total_value_usd?.toLocaleString()}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function OpenClawPanel({
  facilityName,
  onSimulateAlert,
}: {
  facilityName: string;
  onSimulateAlert: () => void;
}) {
  const lastAction = 'Monitoring ASIC thermals — all nominal';
  const lastActionTime = '2 min ago';

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg mb-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-cyan-950/60 border border-cyan-800/50 flex items-center justify-center text-sm">
            <span style={{ fontSize: 14 }}>⚡</span>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-200 tracking-wide flex items-center gap-2">
              OpenClaw Agent
              <span className="ml-2 text-[9px] bg-cyan-950/50 text-cyan-400 border border-cyan-800/50 px-1.5 py-0.5 rounded font-bold uppercase tracking-widest">
                Connected
              </span>
            </div>
            <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold">
              Autonomous monitoring · {facilityName}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse shadow-[0_0_6px_rgba(34,197,94,0.6)]" />
          <span className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold">Active</span>
        </div>
      </div>

      <div className="bg-slate-950/50 border border-slate-800 rounded-xl px-4 py-3 mb-4">
        <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-1">Last agent action</div>
        <div className="text-xs text-slate-300 leading-relaxed">{lastAction}</div>
        <div className="text-[10px] text-slate-600 mt-1">{lastActionTime}</div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 mb-4">
        {OPENCLAW_MONITORS.map((m) => (
          <div key={m.label} className="flex items-center gap-2 text-[11px]">
            <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${m.active ? 'bg-green-500' : 'bg-slate-600'}`} />
            <span className={m.active ? 'text-slate-400' : 'text-slate-600'}>{m.label}</span>
          </div>
        ))}
      </div>

      <div className="bg-cyan-950/20 border border-cyan-900/40 rounded-xl px-4 py-3">
        <div className="text-[10px] text-cyan-400 uppercase tracking-widest font-semibold mb-1">
          Auto-declaration enabled
        </div>
        <div className="text-[11px] text-slate-400 leading-relaxed">
          When OpenClaw detects a critical anomaly, it notifies the
          operator via WhatsApp and automatically triggers IncidentIQ —
          locking BTC price and hash rate baseline at the exact moment
          of detection.
        </div>
      </div>

      <button
        onClick={onSimulateAlert}
        className="w-full mt-4 py-3 bg-violet-950/40 hover:bg-violet-900/40 border border-violet-800/60 hover:border-violet-700/60 text-violet-300 hover:text-violet-200 rounded-xl text-xs font-bold uppercase tracking-widest transition-all"
      >
        ⚡ Simulate OpenClaw Alert
      </button>
    </div>
  );
}

const RISK_FACTORS: Record<string, Array<{ factor: string; probability: 'high' | 'medium' | 'low'; action: string }>> = {
  fire: [
    { factor: 'Transformer stress from electrical surge', probability: 'high', action: 'Inspect transformer before power restoration' },
    { factor: 'Soot contamination on adjacent ASIC units', probability: 'high', action: 'Decontaminate all units within 10ft of fire origin' },
    { factor: 'PDU degradation from heat exposure', probability: 'medium', action: 'Test all PDUs on affected rows before load' },
    { factor: 'Secondary ignition from residual heat', probability: 'medium', action: 'Monitor temperature for 48hrs post-containment' },
    { factor: 'Structural integrity of container walls', probability: 'low', action: 'Structural assessment before re-occupancy' },
  ],
  water: [
    { factor: 'Corrosion on ASIC circuit boards', probability: 'high', action: 'Do not power on any water-contacted units' },
    { factor: 'Mold growth in insulation', probability: 'high', action: 'Industrial drying within 24-48hrs' },
    { factor: 'Electrical panel moisture ingress', probability: 'high', action: 'Full electrical inspection before power restoration' },
    { factor: 'Cooling system contamination', probability: 'medium', action: 'Flush and inspect all cooling lines' },
  ],
  power: [
    { factor: 'Arc flash damage on panels and circuits', probability: 'high', action: 'Thermographic inspection of all electrical panels' },
    { factor: 'UPS battery degradation from deep discharge', probability: 'medium', action: 'Load test all UPS units before relying on backup power' },
    { factor: 'Transformer insulation damage from surge', probability: 'medium', action: 'Transformer oil test before energising' },
    { factor: 'ASIC firmware corruption from sudden shutdown', probability: 'low', action: 'Verify hash rate output on first restart' },
  ],
  cooling: [
    { factor: 'Thermal damage to ASIC chips (sustained >85°C)', probability: 'high', action: 'Benchmark hash rate against spec after restart' },
    { factor: 'Reduced ASIC lifespan from heat stress', probability: 'high', action: 'Document thermal event for warranty and depreciation claims' },
    { factor: 'Secondary cooling unit failure from overload', probability: 'medium', action: 'Inspect all cooling units — overloaded units during the event' },
  ],
  equipment: [
    { factor: 'Cascading PDU failure', probability: 'medium', action: 'Test all PDUs on affected circuit before load' },
    { factor: 'Root cause not yet identified', probability: 'high', action: 'Do not restart until root cause is confirmed' },
  ],
};

function getProbabilityStyle(p: 'high' | 'medium' | 'low') {
  return {
    high: 'bg-red-950/40 text-red-400 border-red-900/50',
    medium: 'bg-amber-950/40 text-amber-400 border-amber-900/50',
    low: 'bg-slate-800/50 text-slate-400 border-slate-700/50',
  }[p];
}

function RiskAnalysisPanel({ incidentType }: { incidentType: string }) {
  const factors = RISK_FACTORS[incidentType] ?? [];
  const highCount = factors.filter(f => f.probability === 'high').length;
  const score = highCount >= 3 ? 'Critical' : highCount >= 2 ? 'High' : highCount === 1 ? 'Medium' : 'Low';
  const scoreStyle = {
    Critical: 'text-red-400 bg-red-950/40 border-red-900/50',
    High: 'text-amber-400 bg-amber-950/40 border-amber-900/50',
    Medium: 'text-yellow-400 bg-yellow-950/40 border-yellow-900/50',
    Low: 'text-green-400 bg-green-950/40 border-green-900/50',
  }[score];

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      <div className="bg-slate-800/40 border-b border-slate-800 px-5 py-3 flex items-center justify-between">
        <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">
          Post-Incident Risk Analysis
        </span>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase tracking-widest ${scoreStyle}`}>
          {score} risk
        </span>
      </div>
      <div className="p-5 space-y-3">
        <div className="flex items-center gap-1.5 bg-cyan-950/20 border border-cyan-900/40 rounded-lg px-3 py-2">
          <span style={{ fontSize: 11 }}>⚡</span>
          <span className="text-[10px] text-cyan-400 font-semibold">
            OpenClaw agent monitoring for secondary incidents
          </span>
        </div>
        <div className="space-y-2">
          {factors.map((f, i) => (
            <div key={i} className="bg-slate-950/50 border border-slate-800 rounded-lg p-3">
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="text-xs text-slate-200 font-medium leading-snug flex-1">{f.factor}</div>
                <span className={`text-[9px] px-1.5 py-0.5 rounded border font-bold uppercase tracking-wider flex-shrink-0 ${getProbabilityStyle(f.probability)}`}>
                  {f.probability}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 leading-snug">→ {f.action}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CoverageStatusRow({ label, assessment, decision }: { label: string, assessment?: string, decision?: CoverageDecision }) {
  const aiColor: Record<string, string> = {
    applies:  'text-green-400 bg-green-950/40 border-green-800/50',
    review:   'text-amber-400 bg-amber-950/40 border-amber-800/50',
    excluded: 'text-red-400 bg-red-950/40 border-red-800/50',
    unknown:  'text-slate-400 bg-slate-800/40 border-slate-700/50',
  };

  const decisionColor: Record<string, string> = {
    approved: 'text-green-400 border-green-500 bg-green-950/40',
    flagged:  'text-amber-400 border-amber-500 bg-amber-950/40',
    excluded: 'text-red-400 border-red-600 bg-red-950/40',
    pending:  'text-slate-400 border-slate-700 bg-slate-800/40',
  };

  return (
    <div className="flex items-center justify-between py-1.5 border-b border-slate-800/50 last:border-0">
      <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{label}</span>
      <div className="flex items-center gap-2">
        <span className={`text-[9px] px-1.5 py-0.5 rounded border font-bold capitalize tracking-tighter ${aiColor[assessment || 'unknown']}`}>
          AI: {assessment || 'unknown'}
        </span>
        {decision && decision.decision !== 'pending' ? (
          <span className={`text-[9px] px-1.5 py-0.5 rounded border font-bold uppercase tracking-widest flex items-center gap-1 ${decisionColor[decision.decision]}`}>
            {decision.decision === 'approved' ? '✓' : decision.decision === 'flagged' ? '⚑' : '✕'} {decision.decision}
          </span>
        ) : (
          <span className="text-[9px] text-slate-600 font-bold uppercase tracking-widest border border-slate-800 px-1.5 py-0.5 rounded">
            Waiting Adjuster
          </span>
        )}
      </div>
    </div>
  );
}

function IdleScreen({ onDeclare, onSimulateAlert, profile, facility }: { onDeclare: () => void; onSimulateAlert: () => void; profile: OperatorProfile; facility: FacilitySetup }) {
  const operatorInitialStr = `${profile.name.split(' ')[0]} ${profile.name.split(' ')[1]?.[0] ?? ''}.`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-300 font-sans selection:bg-cyan-500/30 relative overflow-hidden">
      {/* Background grid + glow (match declaring/triaging) */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-cyan-900/15 rounded-full blur-[100px] pointer-events-none" />

      {/* Top nav */}
      <header className="relative z-10 bg-slate-900/80 backdrop-blur-md border-b border-slate-800 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-slate-900 border border-slate-700 rounded-lg flex items-center justify-center">
            <div className="w-3.5 h-3.5 border-2 border-red-400 rounded-sm shadow-[0_0_8px_rgba(248,113,113,0.3)]" />
          </div>
          <div>
            <div className="text-sm font-bold text-white tracking-wide">Incident<span className="text-cyan-500">IQ</span></div>
            <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold">Operations dashboard</div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => { 
                clearSession(); 
                localStorage.removeItem('incidentiq_active_incident_id');
                window.location.reload(); 
            }}
            className="text-[10px] text-slate-500 hover:text-red-400 transition-colors uppercase tracking-widest font-bold border border-slate-800 hover:border-red-900/50 px-3 py-1.5 rounded-lg"
          >
            Reset System
          </button>
          <div className="flex items-center gap-2 bg-slate-800/80 border border-slate-700 rounded-full px-3 py-1.5">
            <div className="w-5 h-5 rounded-full bg-cyan-950/60 border border-cyan-800/50 flex items-center justify-center text-[10px] font-medium text-cyan-400">
              {profile.name.split(' ')[0][0]}{profile.name.split(' ')[1]?.[0] ?? ''}
            </div>
            <span className="text-xs text-slate-300">{operatorInitialStr} · {facility.name}</span>
          </div>
        </div>
      </header>

      <div className="relative z-10 max-w-5xl mx-auto px-6 py-6">

        {/* Live metrics row */}
        <div className="grid grid-cols-4 gap-3 mb-5">
          {[
            { label: 'Hash rate', value: `${facility.hash_rate_baseline_ths}`, unit: 'TH/s · live', pct: 71, color: '#22d3ee' },
            { label: 'ASICs online', value: `${facility.asic_count_total}`, unit: `of ${facility.asic_count_total} total`, pct: 100, color: '#22d3ee' },
            { label: 'Uptime', value: `99.1%`, unit: 'Last 30 days', pct: 99.1, color: '#22d3ee' },
            { label: 'Power draw', value: `2.84 MW`, unit: 'nominal', pct: 82, color: '#38bdf8' },
          ].map((m) => (
            <div key={m.label} className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 shadow-lg">
              <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-1">{m.label}</div>
              <div className="text-2xl font-medium text-white leading-none">{m.value}</div>
              <div className="text-xs text-slate-500 mt-1">{m.unit}</div>
              <MiniBar pct={m.pct} color={m.color} />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-4 mb-4">
          {/* Recent alerts */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm font-medium text-slate-200">Recent alerts</span>
              <span className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer transition-colors">View all</span>
            </div>
            <div className="space-y-0">
              {[
                { type: 'warning', title: 'ASIC overheat — Row C12', detail: 'Temp 83°C · auto-throttled', time: '14m ago' },
                { type: 'resolved', title: 'PDU fault resolved', detail: 'Row A breaker reset OK', time: '2h ago' },
                { type: 'resolved', title: 'Cooling unit 3 restored', detail: 'Back to nominal 18°C', time: '6h ago' },
              ].map((alert, i) => (
                <div key={i} className="flex items-start gap-3 py-2.5 border-b border-slate-800 last:border-0">
                  <AlertIcon type={alert.type} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-200 leading-snug">{alert.title}</div>
                    <div className="text-xs text-slate-500">{alert.detail}</div>
                  </div>
                  <div className="text-xs text-slate-500 flex-shrink-0">{alert.time}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Facilities */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm font-medium text-slate-200">My facilities</span>
              <span className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer transition-colors">Manage</span>
            </div>
            <div className="space-y-0">
              {[
                { name: facility.name, location: facility.address, hash: facility.hash_rate_baseline_ths, status: facility.status, active: true },
              ].map((fac, i) => (
                <div key={i} className="flex items-start gap-3 py-2.5 border-b border-slate-800 last:border-0">
                  <SiteDot status={fac.status} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-200">{fac.name}</div>
                    <div className="text-xs text-slate-500">{fac.location}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium text-slate-200">{fac.hash} TH/s</div>
                    <StatusPill status={fac.status} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          {/* Facility map */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-200">Facility location</span>
              <span className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold">
                {facility.lat && facility.lon ? `${facility.lat.toFixed(3)}, ${facility.lon.toFixed(3)}` : 'No coordinates'}
              </span>
            </div>
            <div className="text-xs text-slate-500 mb-3">
              {facility.address}
            </div>
            <div className="relative w-full rounded-xl overflow-hidden border border-slate-700/50 bg-slate-950 flex-1 min-h-[160px]">
              {MAPBOX_TOKEN && facility.lat && facility.lon ? (
                <img
                  src={
                    `https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/` +
                    `pin-l+e24b4a(${facility.lon},${facility.lat})/` +
                    `${facility.lon},${facility.lat},13,0/640x320@2x` +
                    `?access_token=${MAPBOX_TOKEN}&logo=false&attribution=false`
                  }
                  alt="Facility location map"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-600 text-xs">
                  <div className="w-8 h-8 rounded-full border border-slate-700 flex items-center justify-center">
                    <span className="text-slate-500 text-lg">📍</span>
                  </div>
                  <div className="text-center leading-relaxed">
                    Map preview unavailable<br />
                    {MAPBOX_TOKEN ? 'Add lat/lon in setup to enable map.' : 'Add VITE_MAPBOX_TOKEN to .env to enable map.'}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div id="openclaw-panel"><OpenClawPanel facilityName={facility.name} onSimulateAlert={onSimulateAlert} /></div>

        {/* Insurance summary */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 mb-5 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-medium text-slate-200">Insurance & policy</span>
            <span className="bg-green-950/50 text-green-400 border border-green-800/50 text-xs px-2.5 py-1 rounded-full font-medium">
              Active · renews {facility.policy_renewal_date}
            </span>
          </div>
          <div className="grid grid-cols-6 gap-4">
            {[
              { label: 'Policy', value: facility.policy_number },
              { label: 'Broker', value: facility.broker_name },
              { label: 'Property limit', value: `$${(facility.property_limit_usd / 1_000_000).toFixed(1)}M` },
              { label: 'BI limit', value: `$${(facility.bi_limit_usd / 1_000_000).toFixed(1)}M` },
              { label: 'Open claims', value: '0' },
              { label: 'Last incident', value: 'None' },
            ].map((item) => (
              <div key={item.label}>
                <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-1">{item.label}</div>
                <div className="text-sm text-slate-200">{item.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Declare incident */}
        <div className="bg-slate-900/80 border border-red-900/50 rounded-2xl p-5 shadow-lg">
          <div className="flex items-start justify-between gap-6">
            <div>
              <div className="text-sm font-medium text-slate-200 mb-1">Declare an incident</div>
              <div className="text-sm text-slate-400 leading-relaxed">
                Activates AI-guided triage for <span className="font-medium text-slate-300">{facility.name}</span>.
                Automatically captures BTC price, hash rate baseline, and weather conditions
                at the moment of declaration.
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {['Fire / smoke', 'Water damage', 'Power outage', 'Cooling failure', 'Equipment failure'].map((t) => (
                  <span key={t} className="text-xs bg-slate-800 text-slate-400 border border-slate-700 px-2.5 py-1 rounded-full">{t}</span>
                ))}
              </div>
            </div>
            <button
              onClick={onDeclare}
              className="flex-shrink-0 bg-red-600 hover:bg-red-500 text-white text-sm font-medium px-6 py-3 rounded-xl transition-all whitespace-nowrap shadow-[0_0_20px_rgba(220,38,38,0.3)] hover:shadow-[0_0_25px_rgba(220,38,38,0.45)] border border-red-500/50"
            >
              Declare incident →
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

const ACTIVE_INCIDENT_KEY = 'incidentiq_active_incident_id';

const GUIDE_STEPS = [
  { step: 1, tag: 'OpenClaw Agent', tagColor: 'text-violet-400', title: 'Meet your AI monitoring agent', body: 'OpenClaw is watching Nevada Site 3 24/7 — ASIC thermals, power anomalies, cooling status. When something crosses a threshold, it fires a WhatsApp alert automatically.', action: 'Simulate an OpenClaw alert →', hint: 'Click the purple "⚡ Simulate OpenClaw Alert" button below the agent panel', hintColor: 'text-violet-400', autoAdvanceOnEvent: 'incident_declared' as const },
  { step: 2, tag: 'Auto-Capture', tagColor: 'text-green-400', title: 'See what was locked in 1 second', body: 'The moment the operator replied YES to OpenClaw — BTC price, hash rate baseline, and weather were all captured automatically. Look at the five stat cards above (BI Loss, Hash Rate, BTC Price, Weather, Hash Rate Source) — each shows the real values with source attribution. This is the evidence foundation for a $600K+ claim.', action: 'Got it — next step →', hint: 'Look at the five stat cards above — each has "✓ Auto" or source labels', hintColor: 'text-green-400' },
  { step: 3, tag: 'AI Triage', tagColor: 'text-cyan-400', title: 'Fill the incident details', body: 'Fill the Quick Fill form in the main section: select Fire/Smoke → Container Row A → 40 ASICs → Yes for all safety questions. Then hit Submit.', action: 'I submitted the form →', hint: 'Scroll to the Quick Fill form in the main section → fill it out and hit Submit ↓', hintColor: 'text-cyan-400' },
  { step: 4, tag: 'Real-time Sync', tagColor: 'text-blue-400', title: 'Now open the Insurer view', body: 'Click "Open ↗" next to "Alera Group — Insurer View" in the Collaborators panel. Open it in a new tab. You\'ll see coverage mapping and BI accumulation update live.', action: 'Opened insurer view →', hint: 'Scroll down to the Collaborators panel → click "Open ↗" ↓', hintColor: 'text-blue-400' },
  { step: 5, tag: 'CRC Dispatch', tagColor: 'text-teal-400', title: 'Open the CRC restoration view', body: 'Click "Open ↗" next to "CRC Restoration — Dispatch". The restoration team already has a pre-filled scope of work based on the fire incident type.', action: 'Opened CRC view →', hint: 'Same Collaborators panel → second "Open ↗" link ↓', hintColor: 'text-teal-400' },
  { step: 6, tag: 'Recovery Monitoring', tagColor: 'text-amber-400', title: 'Complete a restoration milestone', body: 'In the CRC view, check off "Site access granted" and "Mitigation work started". Then switch to the Insurer view — watch the capacity restoration bar update in real time.', action: 'Done — I see it updating →', hint: 'Go to the CRC tab → check the milestone boxes → switch to Insurer tab', hintColor: 'text-amber-400' },
  { step: 7, tag: 'Complete', tagColor: 'text-green-400', title: 'You\'ve seen the full workflow', body: 'Detect → Declare → Triage → Notify → Monitor. Five steps. Zero phone calls. Three companies on one shared real-time system. The claim packet is ready to download.', action: 'Download the adjuster packet ↓', hint: 'Scroll to the bottom of this page → click "Download Adjuster Packet"', hintColor: 'text-green-400', isFinal: true },
];

export default function OperatorView({ profile, facility }: { profile: OperatorProfile; facility: FacilitySetup }) {
  const isDemoMode = profile.id === 'demo-profile-001';
  const [appState, setAppState] = useState<'idle' | 'declaring' | 'triaging' | 'complete'>('idle');
  const [incident, setIncident] = useState<Incident | null>(null);
  const [messages, setMessages] = useState<IncidentMessage[]>([]);
  const [docs, setDocs] = useState<IncidentDocument[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [biLossAccum, setBiLossAccum] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [aiMessageCount, setAiMessageCount] = useState(0);
  const MAX_AI_MESSAGES = 3;
  const [poolApiKey, setPoolApiKey] = useState(import.meta.env.VITE_POOL_API_KEY || '');
  const [decisions, setDecisions] = useState<CoverageDecision[]>([]);
  const [notification, setNotification] = useState<string | null>(null);
  const [guideStep, setGuideStep] = useState(0);
  const [guideVisible, setGuideVisible] = useState(true);
  const [showDeclarationBanner, setShowDeclarationBanner] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // OpenClaw modal state — full-screen WhatsApp simulation
  const [openClawModalOpen, setOpenClawModalOpen] = useState(false);
  const [openClawMessages, setOpenClawMessages] = useState<Array<{ from: 'agent' | 'operator' | 'system'; text: string; highlight?: boolean }>>([]);
  const [openClawTyping, setOpenClawTyping] = useState(false);
  const [openClawActivating, setOpenClawActivating] = useState(false);
  const openClawMessagesEndRef = useRef<HTMLDivElement>(null);

  // Restore active incident on page refresh
  useEffect(() => {
    const savedId = localStorage.getItem(ACTIVE_INCIDENT_KEY);
    if (!savedId) return;
    (async () => {
      try {
        const [savedIncident, savedMessages, savedDocs] = await Promise.all([
          getIncident(savedId),
          getMessages(savedId),
          getDocuments(savedId),
        ]);
        if (savedIncident && savedIncident.status === 'active') {
          setIncident(savedIncident);
          setMessages(savedMessages);
          setDocs(savedDocs);
          setAppState('triaging');
        } else {
          // Incident resolved or deleted — clear saved ID
          localStorage.removeItem(ACTIVE_INCIDENT_KEY);
        }
      } catch (err) {
        console.error("Failed to restore incident", err);
        localStorage.removeItem(ACTIVE_INCIDENT_KEY);
      }
    })();
  }, []); // empty deps — runs once on mount only

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  useEffect(() => {
    let timer: any;
    if (appState === 'triaging' && incident) {
      timer = setInterval(() => {
        const now = new Date().getTime();
        const declared = new Date(incident.declared_at).getTime();
        setElapsedSeconds(Math.floor((now - declared) / 1000));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [appState, incident]);

  useEffect(() => {
    let timer: any;
    if (appState === 'triaging' && incident?.bi_loss_per_hour_usd) {
      timer = setInterval(() => {
        const now = new Date().getTime();
        const declared = new Date(incident.declared_at).getTime();
        const hours = (now - declared) / (1000 * 60 * 60);
        setBiLossAccum(hours * incident.bi_loss_per_hour_usd);
      }, 30000); // update every 30s
    }
    return () => clearInterval(timer);
  }, [appState, incident]);

  // Auto-advance guide from step 0 (simulate alert) to step 1 (auto-capture)
  // when appState changes from 'declaring' to 'triaging'
  useEffect(() => {
    if (appState === 'triaging' && guideStep === 0 && isDemoMode) {
      const timer = setTimeout(() => setGuideStep(1), 1500);
      return () => clearTimeout(timer);
    }
  }, [appState, guideStep, isDemoMode]);

  // Declaration banner: auto-dismiss after 8 seconds
  useEffect(() => {
    if (appState === 'triaging' && showDeclarationBanner) {
      const timer = setTimeout(() => setShowDeclarationBanner(false), 8000);
      return () => clearTimeout(timer);
    }
  }, [appState, showDeclarationBanner]);

  // Push history when moving between internal states
  // so the back button works within the operator view
  useEffect(() => {
    if (appState === 'idle') {
      window.history.replaceState({ appState: 'ready', view: 'idle' }, '', '/');
    } else if (appState === 'triaging') {
      window.history.pushState({ appState: 'ready', view: 'triaging' }, '', '/');
    }
  }, [appState]);

  // Handle back button within operator view
  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      const view = e.state?.view;
      if (view === 'idle' || !e.state?.view) {
        if (appState === 'triaging') {
          setAppState('idle');
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [appState]);

  // OpenClaw modal: auto-scroll as messages appear
  useEffect(() => {
    openClawMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [openClawMessages, openClawTyping]);

  useEffect(() => {
    if (!incident) return;
    const subInc = subscribeToIncident(incident.id, (payload) => {
      setIncident(payload.new);
    });
    const subMsg = subscribeToMessages(incident.id, (payload) => {
      setMessages(prev => [...prev, payload.new]);
    });
    const subDocs = subscribeToDocuments(incident.id, (payload) => {
      if (payload.eventType === 'INSERT') {
        setDocs(prev => [...prev, payload.new].sort((a, b) => a.priority - b.priority));
      } else if (payload.eventType === 'UPDATE') {
        setDocs(prev => prev.map(d => d.id === payload.new.id ? payload.new : d).sort((a, b) => a.priority - b.priority));
      }
    });

    supabase
      .from('coverage_decisions')
      .select()
      .eq('incident_id', incident.id)
      .then(({ data }) => setDecisions(data || []));

    const subDecisions = supabase
      .channel('coverage_decisions_op')
      .on('postgres_changes', {
        event: '*', schema: 'public',
        table: 'coverage_decisions',
        filter: `incident_id=eq.${incident.id}`,
      }, (payload) => {
        const decision = payload.new as CoverageDecision;
        const lineLabels: Record<string, string> = {
          'property': 'Property',
          'equipment_breakdown': 'Equipment Breakdown',
          'business_interruption': 'Business Interruption',
          'flood': 'Flood Exclusion'
        };
        const label = lineLabels[decision.coverage_line] || decision.coverage_line;
        setNotification(`${decision.decided_by || 'Adjuster'} ${decision.decision} ${label} coverage · ${new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`);
        
        setDecisions(prev => {
          const existing = prev.findIndex(d => d.coverage_line === decision.coverage_line);
          if (existing >= 0) {
            const updated = [...prev];
            updated[existing] = decision;
            return updated;
          }
          return [...prev, decision];
        });
        
        // Hide notification after a while
        setTimeout(() => setNotification(null), 8000);
      })
      .subscribe();

    return () => {
      subInc.unsubscribe();
      subMsg.unsubscribe();
      subDocs.unsubscribe();
      subDecisions.unsubscribe();
    };
  }, [incident?.id]);

  const handleDeclare = async () => {
    setAppState('declaring');
    try {
      let baseline = facility.hash_rate_baseline_ths;
      let poolData = null;

      if (poolApiKey) {
        try {
          poolData = await fetchPoolHashRateHistory(poolApiKey);
          baseline = poolData.baseline_ths;
        } catch (e) {
          console.error("Failed to fetch pool data", e);
        }
      }

      const newIncident = await createIncident({
        facility_id: facility.id,
        facility_name: facility.name,
        facility_address: facility.address,
        policy_number: facility.policy_number,
        status: 'active',
      });
      setIncident(newIncident);

      const data = await captureDeclarationData(facility.lat, facility.lon, baseline);

      const updatedIncident = await updateIncident(newIncident.id, {
        btc_price_usd: data.btc_price_usd,
        weather_data: data.weather_data,
        hash_rate_baseline_ths: baseline,
        bi_loss_per_hour_usd: data.bi_loss_per_hour_usd,
        estimated_recovery_days_min: data.estimated_recovery_days_min,
        estimated_recovery_days_max: data.estimated_recovery_days_max,
        claim_data: {
          network_hash_rate_at_incident: data.network_hash_rate_eh,
          pool_data: poolData,
          facility_lat: facility.lat,
          facility_lon: facility.lon,
          facility_address: facility.address,
        }
      });
      setIncident(updatedIncident);

      await initDocumentChecklist(newIncident.id, 'unknown', facility.hash_rate_baseline_ths, facility.id);

      if (poolData) {
        const docs = await getDocuments(newIncident.id);
        const hrDoc = docs.find(d => d.doc_type === 'hash_rate_history');
        if (hrDoc) {
          await updateDocumentStatus(hrDoc.id, 'auto_collected', { data: poolData });
        }
      }

      const initialDocs = await getDocuments(newIncident.id);
      setDocs(initialDocs);

      const openingMessage = await generateOpeningMessage(facility.name);
      await saveMessage({
        incident_id: newIncident.id,
        role: 'assistant',
        content: openingMessage,
        extracted_fields: {}
      });

      localStorage.setItem(ACTIVE_INCIDENT_KEY, newIncident.id);
      setAppState('triaging');
    } catch (e) {
      console.error(e);
      setAppState('idle');
    }
  };

  const handleOpenClawSimulate = async () => {
    setOpenClawModalOpen(true);
    setOpenClawMessages([]);
    setOpenClawTyping(false);
    setOpenClawActivating(false);

    const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

    const addMessage = async (
      from: 'agent' | 'operator' | 'system',
      text: string,
      typingDelay = 1200,
      highlight = false
    ) => {
      setOpenClawTyping(true);
      await delay(typingDelay);
      setOpenClawTyping(false);
      setOpenClawMessages(prev => [...prev, { from, text, highlight }]);
      await delay(400);
    };

    await addMessage('agent',
      '⚠️ THERMAL ALERT — Row C12\nTemperature: 87°C (threshold: 85°C)\n3 ASICs throttled. Possible cooling failure detected.',
      1500
    );

    await addMessage('agent',
      'Facility: Nevada Site 3\nBaseline hash rate: 140.5 TH/s\nCurrent BTC price: $71,404\n\nDeclare incident and activate IncidentIQ?',
      1800,
      true
    );

    await addMessage('operator', 'YES', 800);

    await addMessage('agent',
      '✅ IncidentIQ activated.\n\nLocked at T+0:\n• BTC price: $71,404\n• Hash rate baseline: 140.5 TH/s\n• Weather: Clear, 24°C, Henderson NV\n• Incident timestamp: ' + new Date().toLocaleTimeString(),
      1600,
      true
    );

    await addMessage('agent',
      '📡 Notifying parties...\n• Alera Group adjuster — notified\n• CRC Restoration dispatcher — notified\n• FNOL documentation started',
      2000
    );

    await addMessage('system',
      'Opening IncidentIQ triage dashboard...',
      1000
    );

    setOpenClawActivating(true);
    await delay(2500);

    setOpenClawModalOpen(false);
    handleDeclare();
  };

  const useDemoDoc = async (docType: string) => {
    if (!incident) return;

    const demoData: Record<string, object> = {
      photos: {
        demo: true,
        files: [
          { name: 'incident_photo_01.jpg', description: 'Container Row A — fire damage visible on units 1-12', captured_at: new Date().toISOString() },
          { name: 'incident_photo_02.jpg', description: 'Electrical panel — arc marks on breaker row C', captured_at: new Date().toISOString() },
          { name: 'incident_photo_03.jpg', description: 'Overview of affected zone before mitigation', captured_at: new Date().toISOString() },
        ],
        note: 'Demo data — replace with actual site photos before submitting claim',
      },
      utility_statements: {
        demo: true,
        provider: 'NV Energy',
        account_number: 'NVE-2024-88847',
        period: '12 months',
        months: [
          { month: 'Feb 2025', kwh: 487200, cost_usd: 34104 },
          { month: 'Jan 2025', kwh: 492800, cost_usd: 34496 },
          { month: 'Dec 2024', kwh: 501400, cost_usd: 35098 },
          { month: 'Nov 2024', kwh: 489600, cost_usd: 34272 },
          { month: 'Oct 2024', kwh: 495100, cost_usd: 34657 },
          { month: 'Sep 2024', kwh: 478300, cost_usd: 33481 },
        ],
        avg_monthly_kwh: 490733,
        avg_monthly_cost_usd: 34351,
        note: 'Demo data — replace with actual utility portal export before submitting claim',
      },
      fire_report: {
        demo: true,
        report_number: 'HFPD-2025-00847',
        responding_unit: 'Henderson Fire Station 93',
        arrived_at: new Date().toISOString(),
        cause_determination: 'Electrical arc — under investigation',
        note: 'Demo data — request actual report from fire department within 48 hours',
      },
    };

    const data = demoData[docType];
    if (!data) return;

    const doc = docs.find(d => d.doc_type === docType);
    if (!doc) return;

    await updateDocumentStatus(doc.id, 'uploaded', { data });
    setDocs(prev => prev.map(d =>
      d.doc_type === docType ? { ...d, status: 'uploaded', data: data as Record<string, unknown> } : d
    ));
  };

  const handleSend = async (text: string = input) => {
    if (!text.trim() || !incident) return;

    if (aiMessageCount >= MAX_AI_MESSAGES) {
      const completionMsg: IncidentMessage = {
        id: Math.random().toString(36).slice(2),
        incident_id: incident.id,
        role: 'assistant',
        content: 'Triage complete. All collected data has been saved to your claim package. Use the Quick-Fill form below to add any remaining details, or proceed to download your adjuster packet.',
        created_at: new Date().toISOString(),
        extracted_fields: {}
      };
      setMessages(prev => [...prev, completionMsg]);
      return;
    }

    setInput('');
    setIsTyping(true);

    try {
      await saveMessage({
        incident_id: incident.id,
        role: 'user',
        content: text,
        extracted_fields: {}
      });

      const history = messages.map(m => ({ role: m.role, content: m.content }));
      const { message, extractedFields } = await sendTriageMessage(history, text, incident);

      setAiMessageCount(prev => prev + 1);

      await saveMessage({
        incident_id: incident.id,
        role: 'assistant',
        content: message,
        extracted_fields: extractedFields
      });

      if (Object.keys(extractedFields).length > 0) {
        const isFirstTypeExtraction = !incident.incident_type && extractedFields.incident_type;

        let updates = { ...extractedFields };
        if (extractedFields.incident_type && incident.btc_price_usd) {
          const biCalc = calculateBI(incident.hash_rate_baseline_ths || 0, incident.btc_price_usd, extractedFields.incident_type, incident.claim_data?.network_hash_rate_at_incident || 600);
          updates = { ...updates, ...biCalc };
        }

        await updateIncident(incident.id, updates);

        if (isFirstTypeExtraction) {
          await initDocumentChecklist(incident.id, extractedFields.incident_type, facility.hash_rate_baseline_ths, facility.id);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsTyping(false);
    }
  };

  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, docId: string, docType: string) => {
    const file = e.target.files?.[0];
    if (!file || !incident) return;

    setUploadingDocId(docId);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${incident.id}/${docType}_${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('incident-docs')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('incident-docs')
        .getPublicUrl(fileName);

      await updateDocumentStatus(docId, 'uploaded', { file_url: publicUrl });

      // Update claim_data
      const updatedClaimData = { ...incident.claim_data, [docType]: publicUrl };
      await updateIncident(incident.id, { claim_data: updatedClaimData });

    } catch (err) {
      console.error("Upload failed", err);
      alert("Upload failed. Please try again.");
    } finally {
      setUploadingDocId(null);
    }
  };

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const DemoGuidePanel = () => (
    <>
      {isDemoMode && guideVisible && (
        <div className="fixed bottom-6 right-6 w-80 z-50 animate-in slide-in-from-bottom-4" id="demo-guide">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
            <div className={`h-1 w-full ${
              guideStep === 0 ? 'bg-violet-500' :
              guideStep === 1 ? 'bg-green-500' :
              guideStep === 2 ? 'bg-cyan-500' :
              guideStep === 3 ? 'bg-blue-500' :
              guideStep === 4 ? 'bg-teal-500' :
              guideStep === 5 ? 'bg-amber-500' :
              'bg-green-500'
            }`} />
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm">⚡</span>
                  <span className={`text-[10px] font-bold uppercase tracking-widest ${GUIDE_STEPS[guideStep].tagColor}`}>
                    {GUIDE_STEPS[guideStep].tag}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-600 font-medium">
                    {guideStep + 1}/{GUIDE_STEPS.length}
                  </span>
                  <button
                    onClick={() => setGuideVisible(false)}
                    className="text-slate-600 hover:text-slate-400 text-base leading-none w-5 h-5 flex items-center justify-center rounded hover:bg-slate-800 transition-colors"
                  >
                    ×
                  </button>
                </div>
              </div>
              <div className="h-1 bg-slate-800 rounded-full overflow-hidden mb-4">
                <div
                  className="h-full bg-cyan-500 rounded-full transition-all duration-500"
                  style={{ width: `${((guideStep + 1) / GUIDE_STEPS.length) * 100}%` }}
                />
              </div>
              <div className="text-sm font-bold text-white mb-2 leading-snug">
                {GUIDE_STEPS[guideStep].title}
              </div>
              <div className="text-xs text-slate-400 leading-relaxed mb-4">
                {GUIDE_STEPS[guideStep].body}
              </div>
              <div className={`flex items-start gap-2 rounded-xl px-3 py-2.5 mb-4 border ${
                guideStep === 0 ? 'bg-violet-950/30 border-violet-900/50' :
                guideStep === 1 ? 'bg-green-950/30 border-green-900/50' :
                guideStep === 2 ? 'bg-cyan-950/30 border-cyan-900/50' :
                guideStep === 3 ? 'bg-blue-950/30 border-blue-900/50' :
                guideStep === 4 ? 'bg-teal-950/30 border-teal-900/50' :
                guideStep === 5 ? 'bg-amber-950/30 border-amber-900/50' :
                'bg-green-950/30 border-green-900/50'
              }`}>
                <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 mt-1 animate-pulse ${
                  guideStep === 0 ? 'bg-violet-400' :
                  guideStep === 1 ? 'bg-green-400' :
                  guideStep === 2 ? 'bg-cyan-400' :
                  guideStep === 3 ? 'bg-blue-400' :
                  guideStep === 4 ? 'bg-teal-400' :
                  guideStep === 5 ? 'bg-amber-400' :
                  'bg-green-400'
                }`} />
                <div className={`text-[11px] font-medium leading-snug ${GUIDE_STEPS[guideStep].hintColor}`}>
                  {GUIDE_STEPS[guideStep].hint}
                </div>
              </div>
              <div className="flex gap-2">
                {guideStep > 0 && (
                  <button
                    onClick={() => setGuideStep(s => Math.max(0, s - 1))}
                    className="px-3 py-2 text-xs text-slate-500 hover:text-slate-300 border border-slate-800 hover:border-slate-700 rounded-xl transition-colors"
                  >
                    ←
                  </button>
                )}
                <button
                  onClick={() => {
                    if (GUIDE_STEPS[guideStep].isFinal) {
                      setGuideVisible(false);
                    } else {
                      setGuideStep(s => Math.min(GUIDE_STEPS.length - 1, s + 1));
                    }
                  }}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all border text-white ${
                    guideStep === 0 ? 'bg-violet-600 hover:bg-violet-500 border-violet-500' :
                    guideStep === 1 ? 'bg-green-700 hover:bg-green-600 border-green-600' :
                    guideStep === 2 ? 'bg-cyan-600 hover:bg-cyan-500 border-cyan-500' :
                    guideStep === 3 ? 'bg-blue-600 hover:bg-blue-500 border-blue-500' :
                    guideStep === 4 ? 'bg-teal-600 hover:bg-teal-500 border-teal-500' :
                    guideStep === 5 ? 'bg-amber-600 hover:bg-amber-500 border-amber-500' :
                    'bg-green-600 hover:bg-green-500 border-green-500'
                  }`}
                >
                  {GUIDE_STEPS[guideStep].action}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {isDemoMode && !guideVisible && (
        <button
          onClick={() => setGuideVisible(true)}
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-slate-900 border border-violet-800/60 text-violet-400 rounded-full px-4 py-2.5 text-xs font-bold uppercase tracking-widest shadow-xl hover:border-violet-600 hover:bg-violet-950/30 transition-all"
        >
          <span>⚡</span> Demo Guide
        </button>
      )}
    </>
  );

  if (appState === 'idle') {
    return (
      <>
        <IdleScreen onDeclare={handleDeclare} onSimulateAlert={handleOpenClawSimulate} profile={profile} facility={facility} />
        <DemoGuidePanel />
        {openClawModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(0, 0, 0, 0.85)', backdropFilter: 'blur(4px)' }}
          >
            <div className="w-full max-w-md bg-slate-900 rounded-3xl overflow-hidden shadow-2xl border border-slate-700">
              <div className="bg-[#1a2e2e] px-5 py-4 flex items-center gap-3 border-b border-slate-800">
                <div className="w-10 h-10 rounded-full bg-violet-700 flex items-center justify-center text-lg font-bold text-white shadow-lg">⚡</div>
                <div className="flex-1">
                  <div className="text-sm font-bold text-white">OpenClaw Agent</div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                    <div className="text-[11px] text-green-400 font-medium">online · monitoring {facility.name}</div>
                  </div>
                </div>
                <button
                  onClick={() => !openClawActivating && setOpenClawModalOpen(false)}
                  className="text-slate-500 hover:text-slate-300 text-xl w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-800 transition-colors"
                >
                  ×
                </button>
              </div>
              <div
                className="p-4 space-y-3 overflow-y-auto"
                style={{ minHeight: 280, maxHeight: 420, background: 'linear-gradient(180deg, #0d1117 0%, #111827 100%)' }}
              >
                {openClawMessages.length === 0 && !openClawTyping && (
                  <div className="flex items-center justify-center h-32">
                    <div className="text-xs text-slate-600 uppercase tracking-widest font-semibold animate-pulse">OpenClaw detecting anomaly...</div>
                  </div>
                )}
                {openClawMessages.map((msg, i) => (
                  <div
                    key={i}
                    className={`flex ${msg.from === 'operator' ? 'justify-end' : msg.from === 'system' ? 'justify-center' : 'justify-start'} animate-in slide-in-from-bottom-2 duration-300`}
                  >
                    {msg.from === 'system' ? (
                      <div className="flex items-center gap-2 bg-slate-800/60 rounded-full px-4 py-1.5">
                        <div className="w-1.5 h-1.5 rounded-full bg-cyan-500 animate-pulse" />
                        <span className="text-[11px] text-cyan-400 font-semibold">{msg.text}</span>
                      </div>
                    ) : (
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-3 shadow-lg ${
                          msg.from === 'operator' ? 'bg-[#005c4b] rounded-tr-sm'
                            : msg.highlight ? 'bg-violet-900/60 border border-violet-700/60 rounded-tl-sm'
                            : 'bg-[#1f2c34] rounded-tl-sm'
                        }`}
                      >
                        {msg.highlight && msg.from === 'agent' && (
                          <div className="flex items-center gap-1.5 mb-2">
                            <div className="w-1 h-1 rounded-full bg-violet-400" />
                            <span className="text-[9px] text-violet-400 font-bold uppercase tracking-widest">Key action</span>
                          </div>
                        )}
                        <div className="text-[12px] text-white leading-relaxed whitespace-pre-line">{msg.text}</div>
                        <div className="text-[9px] text-slate-500 mt-1.5 text-right">
                          {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {msg.from === 'operator' && ' ✓✓'}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {openClawTyping && (
                  <div className="flex justify-start animate-in slide-in-from-bottom-2">
                    <div className="bg-[#1f2c34] rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
                      <div className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                      <div className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                      <div className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                )}
                <div ref={openClawMessagesEndRef} />
              </div>
              <div className="px-5 py-4 bg-[#1a2e2e] border-t border-slate-800">
                {openClawActivating ? (
                  <div className="flex items-center justify-center gap-3">
                    <div className="w-4 h-4 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm font-bold text-cyan-400 uppercase tracking-widest">Activating IncidentIQ...</span>
                  </div>
                ) : openClawMessages.length === 0 ? (
                  <div className="text-center text-xs text-slate-600 uppercase tracking-widest font-semibold">Incoming alert from agent...</div>
                ) : (
                  <div className="text-center text-xs text-slate-600 uppercase tracking-widest font-semibold">
                    {openClawTyping ? 'Agent responding...' : 'Conversation in progress'}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  if (appState === 'declaring') {
    return (
      <>
        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center relative overflow-hidden selection:bg-cyan-500/30">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none"></div>
          <div className="z-10 flex flex-col items-center">
            <div className="relative w-24 h-24 mb-8">
              <div className="absolute inset-0 rounded-full border-t-2 border-cyan-500 animate-spin"></div>
              <div className="absolute inset-2 rounded-full border-r-2 border-purple-500 animate-[spin_1.5s_reverse_infinite]"></div>
              <div className="absolute inset-4 rounded-full border-b-2 border-red-500 animate-[spin_2s_linear_infinite]"></div>
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-2 h-2 bg-cyan-500 rounded-full shadow-[0_0_10px_rgba(6,182,212,1)]"></div>
              </div>
            </div>
            <h2 className="text-white text-xl font-medium tracking-wide mb-2">Establishing Baseline</h2>
            <p className="text-slate-500 text-sm font-mono animate-pulse">Fetching BTC price, weather, and Bittensor state...</p>
          </div>
        </div>
        <DemoGuidePanel />
      </>
    );
  }

  const docsDone = docs.filter(d => ['auto_collected', 'uploaded'].includes(d.status)).length;
  const docsTotal = docs.length;

  return (
    <>
    <div className="flex flex-col h-screen bg-slate-950 text-slate-300 font-sans selection:bg-cyan-500/30">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 bg-slate-900/80 backdrop-blur-md border-b border-slate-800 shadow-sm z-10">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-red-600 shadow-[0_0_10px_rgba(220,38,38,0.8)]"></span>
            </span>
            <h1 className="font-bold text-lg tracking-widest text-white uppercase">Incident Active</h1>
          </div>
          <div className="text-sm font-mono text-cyan-400 bg-cyan-950/30 border border-cyan-900/50 px-3 py-1.5 rounded-md shadow-[inset_0_0_10px_rgba(6,182,212,0.1)]">
            T+ {formatTime(elapsedSeconds)}
          </div>
          <div className="flex items-center gap-1.5 bg-cyan-950/40 border border-cyan-900/50 rounded-full px-3 py-1">
            <span style={{ fontSize: 12 }}>⚡</span>
            <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-widest">
              OpenClaw notified
            </span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => { 
                clearSession(); 
                localStorage.removeItem('incidentiq_active_incident_id');
                window.location.reload(); 
            }}
            className="text-[10px] text-slate-500 hover:text-red-400 transition-colors uppercase tracking-widest font-bold border border-slate-800 hover:border-red-900/50 px-3 py-1.5 rounded-lg"
          >
            Reset Session
          </button>
          <div className="flex items-center gap-3">
            <span className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">Operator:</span>
            <span className="text-xs text-slate-300 bg-slate-800 px-2 py-1 rounded border border-slate-700">{profile.name}</span>
            <span className="text-xs text-slate-500">·</span>
            <span className="text-xs text-slate-300 bg-slate-800 px-2 py-1 rounded border border-slate-700">{facility.name}</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
        <main className="flex flex-1 overflow-hidden relative">
        {/* Background Grid */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none"></div>

        {/* Declaration banner — what was auto-captured */}
        {appState === 'triaging' && showDeclarationBanner && (
          <div className="absolute top-0 left-0 right-0 z-20 bg-green-950/40 border-b border-green-900/50 px-6 py-3 flex items-center justify-between">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                <div className="text-[10px] text-green-400 font-bold uppercase tracking-widest">
                  Auto-captured at T+0
                </div>
              </div>
              <div className="flex items-center gap-5 text-xs text-green-300 flex-wrap">
                <span className="flex items-center gap-1">
                  <span className="text-green-600">$</span>
                  BTC locked: <strong>${incident?.btc_price_usd?.toLocaleString()}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="text-green-600">⚡</span>
                  Hash rate: <strong>{incident?.hash_rate_baseline_ths} TH/s</strong>
                </span>
                {incident?.weather_data && (
                  <span className="flex items-center gap-1">
                    <span className="text-green-600">🌤</span>
                    Weather: <strong>
                      {(incident.weather_data as any).temperature_c}°C, {(incident.weather_data as any).wind_speed_kmh ?? '—'} km/h
                    </strong>
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <span className="text-green-600">⏱</span>
                  Timestamped: <strong>{new Date(incident?.declared_at ?? '').toLocaleTimeString()}</strong>
                </span>
                <span className="text-green-600/60 text-[10px] font-bold uppercase tracking-widest">
                  · Sources: CoinGecko · Open-Meteo · Equipment Inventory
                </span>
              </div>
            </div>
            <button onClick={() => setShowDeclarationBanner(false)} className="text-green-700 hover:text-green-500 text-lg leading-none">×</button>
          </div>
        )}

        {/* LEFT: Main content content */}
        <section className={`flex-1 overflow-y-auto p-6 space-y-6 min-w-0 z-10 ${appState === 'triaging' && showDeclarationBanner ? 'pt-16' : ''}`}>
          
          {notification && (
            <div className="bg-green-600 text-white px-4 py-3 rounded-xl flex items-center justify-between shadow-[0_0_20px_rgba(22,163,74,0.4)] animate-in fade-in slide-in-from-top-4 duration-500 border border-green-500">
              <div className="flex items-center gap-3">
                <CheckCircle size={18} />
                <span className="text-sm font-bold uppercase tracking-widest">{notification}</span>
              </div>
              <button onClick={() => setNotification(null)} className="text-white/60 hover:text-white transition-colors uppercase text-[10px] font-bold tracking-widest">Dismiss</button>
            </div>
          )}

          {/* BI Loss + Key Stats Row */}
          <div className="grid grid-cols-5 gap-3">
            <div className="bg-red-950/20 border border-red-900/40 rounded-xl p-4 shadow-lg flex flex-col justify-center relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-2 opacity-10 group-hover:opacity-20 transition-opacity">
                <AlertTriangle size={64} className="text-red-500" />
              </div>
              <div className="text-[10px] text-red-400 uppercase tracking-widest font-bold mb-1">Business interruption loss</div>
              <div className="text-3xl font-bold text-red-100 tracking-tight">
                ${biLossAccum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[10px] text-red-500/80 mt-1.5 font-mono">
                EST: ${(incident?.bi_loss_per_hour_usd || 0).toLocaleString()}/hr
              </div>
              <div className="text-[9px] text-red-700 mt-0.5 font-bold uppercase tracking-wider">
                Declaration basis locked
              </div>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col justify-center">
              <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Hash rate lost</div>
              <div className="text-2xl font-bold text-white tracking-tight">{facility.hash_rate_baseline_ths} <span className="text-sm font-normal text-slate-500 uppercase">TH/s</span></div>
              <div className="text-[10px] text-red-500 mt-1.5 font-bold flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-red-500" /> 100% OFFLINE
              </div>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col justify-center">
              <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">BTC Price at Declaration</div>
              <div className="text-2xl font-bold text-white tracking-tight">${incident?.btc_price_usd?.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</div>
              <div className="text-[10px] text-cyan-500 mt-1.5 font-bold flex items-center gap-1.5 uppercase">
                <CheckCircle size={10} /> Claim Basis Locked
              </div>
            </div>

            {/* Weather card */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col justify-center">
              <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Weather at T+0</div>
              {incident?.weather_data ? (
                <>
                  <div className="text-lg font-bold text-white tracking-tight leading-none">
                    {(incident.weather_data as any).temperature_c ?? '—'}°C
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">
                    Wind: {(incident.weather_data as any).wind_speed_kmh ?? '—'} km/h<br />
                    Open-Meteo API
                  </div>
                  <div className="text-[9px] text-cyan-600 mt-1.5 font-bold uppercase tracking-wider">
                    ✓ Open-Meteo · Auto
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-600 italic">Capturing...</div>
              )}
            </div>

            {/* Hash Rate Source card */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 shadow-lg flex flex-col justify-center">
              <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-1">Hash Rate Source</div>
              <div className="text-lg font-bold text-white tracking-tight leading-none">
                {facility.hash_rate_baseline_ths} TH/s
              </div>
              <div className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">
                {facility.asic_count_total} ASICs<br />
                90-day baseline avg<br />
                From equipment inventory
              </div>
              <div className="text-[9px] text-cyan-600 mt-1.5 font-bold uppercase tracking-wider">
                ✓ Setup inventory · Auto
              </div>
            </div>
          </div>

          {/* Collaborators strip */}
          <div className="bg-slate-900/90 border border-emerald-500/40 rounded-xl px-5 py-3.5 shadow-[0_0_25px_rgba(16,185,129,0.25)]" id="insurer-link">
            <div className="flex items-center gap-2 mb-3">
              <Send size={14} className="text-emerald-400 drop-shadow-[0_0_10px_rgba(16,185,129,0.8)]" />
              <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-widest">
                Live Collaborators
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Alera Group — Insurer View', sub: 'Live BI counter, coverage mapping, documentation', path: '/insurer', color: 'border-blue-800/50 bg-blue-950/20 hover:border-blue-700/50' },
                { label: 'CRC Restoration — Dispatch', sub: 'Scope of work, milestone tracking, site status', path: '/crc', color: 'border-teal-800/50 bg-teal-950/20 hover:border-teal-700/50' },
              ].map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => window.open(`${c.path}?incident=${incident?.id}`, '_blank')}
                  className={`rounded-xl border p-3 transition-colors text-left w-full cursor-pointer ${c.color}`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="text-xs font-bold text-slate-200">{c.label}</div>
                    <span className="text-[10px] text-cyan-400 font-bold uppercase tracking-widest whitespace-nowrap flex-shrink-0">
                      Open ↗
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 leading-relaxed">{c.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Quick Fill — Incident Details Form */}
          {incident && (
            <div className="bg-slate-900/80 border border-slate-700/50 rounded-xl overflow-hidden shadow-lg">
              <div className="px-5 py-4 border-b border-slate-800 bg-slate-800/30 flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
                <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">
                  Incident Details — Quick Fill
                </span>
                <span className="ml-auto text-[10px] text-slate-500">
                  Fill this to generate coverage mapping and update all dashboards
                </span>
              </div>
              <div className="px-5 pb-5 pt-4">
                <QuickFillForm
                  incident={incident!}
                  facilityId={facility.id}
                  hashRateBaseline={facility.hash_rate_baseline_ths ?? 142.5}
                  onComplete={(fields) => {
                    setIncident(prev => prev ? { ...prev, ...fields } : prev);
                  }}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-6">
            <div className="col-span-2 space-y-6">
              {/* Required Documentation */}
              <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden shadow-2xl backdrop-blur-md">
                <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-800/30">
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="text-cyan-500" />
                    <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Required documentation</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Progress: {docsDone}/{docsTotal} collected</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 mb-3 px-5 pt-2">
                  Green = captured automatically. Amber = pending. Red = needs your action.
                </div>
                <div>
                  {docs.map(doc => (
                    <div key={doc.id} className="px-5 py-4 border-b border-slate-800/50 last:border-0 hover:bg-slate-800/20 transition-colors group">
                      <div className="flex items-start gap-4">
                        <div className="mt-1.5"><StatusDot status={doc.status} /></div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <div className="text-sm font-medium text-slate-200">{doc.label}</div>
                            {doc.status === 'auto_collected' && (
                              <span className="text-[9px] bg-cyan-950/50 text-cyan-500 border border-cyan-800/40 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">Auto</span>
                            )}
                            {doc.status === 'uploaded' && (
                              <span className="text-[9px] bg-green-950/50 text-green-500 border border-green-800/40 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">Uploaded</span>
                            )}
                          </div>
                          {doc.status === 'missing' && doc.instructions && (
                            <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{doc.instructions}</div>
                          )}
                          {doc.status === 'auto_collected' && (
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              <div className="text-[10px] text-cyan-600 font-bold uppercase tracking-wider">
                                ✓ Auto-collected
                              </div>
                              {doc.doc_type === 'btc_price' && incident?.btc_price_usd && (
                                <div className="text-[10px] text-slate-500">
                                  ${incident.btc_price_usd.toLocaleString()} · CoinGecko API · {new Date(incident.declared_at).toLocaleTimeString()}
                                </div>
                              )}
                              {doc.doc_type === 'weather' && incident?.weather_data && (
                                <div className="text-[10px] text-slate-500">
                                  {(incident.weather_data as any).temperature_c}°C · {(incident.weather_data as any).wind_speed_kmh ?? '—'} km/h · Open-Meteo API
                                </div>
                              )}
                              {doc.doc_type === 'hash_rate_history' && (
                                <div className="text-[10px] text-slate-500">
                                  {incident?.hash_rate_baseline_ths} TH/s avg · {facility.asic_count_total} ASICs · Equipment inventory
                                </div>
                              )}
                              {doc.doc_type === 'incident_declaration' && (
                                <div className="text-[10px] text-slate-500">
                                  {new Date(incident?.declared_at ?? '').toLocaleString()} · Cryptographic timestamp
                                </div>
                              )}
                              {doc.doc_type === 'sov' && (
                                <div className="text-[10px] text-slate-500">
                                  {facility.asic_count_total} ASICs · Est. ${((facility.asic_count_total ?? 0) * 4800).toLocaleString()} · Setup inventory
                                </div>
                              )}
                              {!['btc_price','weather','hash_rate_history','incident_declaration','sov'].includes(doc.doc_type) && (
                                <div className="text-[10px] text-slate-500">
                                  Source: {doc.source?.replace(/_/g, ' ')}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Expandable viewers */}
                          {doc.doc_type === 'sov' && doc.status === 'auto_collected' && <SovViewer data={doc.data} />}
                        </div>
                        <div className="flex flex-col items-end gap-2 flex-shrink-0">
                          {uploadingDocId === doc.id ? (
                            <span className="text-[10px] bg-slate-800 border-slate-700 text-cyan-400 font-mono flex items-center gap-1.5 px-3 py-1.5 rounded-lg">
                              <div className="w-1.5 h-1.5 border border-cyan-400 border-t-transparent rounded-full animate-spin"></div>
                              UPLOADING
                            </span>
                          ) : (doc.status === 'missing' || doc.status === 'pending') ? (
                            <div className="flex items-center gap-3">
                              {['photos', 'utility_statements', 'fire_report'].includes(doc.doc_type) && (
                                <button onClick={() => useDemoDoc(doc.doc_type)}
                                  className="text-[10px] text-slate-500 hover:text-cyan-400 transition-colors uppercase tracking-widest font-bold">
                                  Use demo →
                                </button>
                              )}
                              <label className="cursor-pointer text-xs bg-cyan-600/10 hover:bg-cyan-600/20 text-cyan-400 border border-cyan-600/30 px-4 py-2 rounded-lg font-bold transition-all shadow-sm">
                                UPLOAD
                                <input
                                  type="file"
                                  className="hidden"
                                  onChange={(e) => handleFileUpload(e, doc.id, doc.doc_type)}
                                  disabled={uploadingDocId !== null}
                                />
                              </label>
                            </div>
                          ) : (
                            <button className="text-[10px] text-slate-500 hover:text-slate-300 uppercase tracking-widest font-bold">View document</button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-6">
              {/* Facility Map */}
              <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
                <div className="bg-slate-800/40 border-b border-slate-800 px-5 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle size={14} className="text-cyan-400" />
                    <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Facility Location</span>
                  </div>
                  {facility.lat && facility.lon && (
                    <span className="text-[9px] text-slate-500 uppercase tracking-widest font-bold">
                      {facility.lat.toFixed(3)}, {facility.lon.toFixed(3)}
                    </span>
                  )}
                </div>
                <div className="p-5 pt-4 space-y-3">
                  {facility.address && (
                    <div className="text-[11px] text-slate-500">
                      {facility.address}
                    </div>
                  )}
                  <div className="relative w-full rounded-xl overflow-hidden border border-slate-700/60 bg-slate-950" style={{ height: 180 }}>
                    {MAPBOX_TOKEN && facility.lat && facility.lon ? (
                      <img
                        src={
                          `https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/` +
                          `pin-l+e24b4a(${facility.lon},${facility.lat})/` +
                          `${facility.lon},${facility.lat},13,0/640x320@2x` +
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
                          {MAPBOX_TOKEN ? 'Add lat/lon in setup to enable map.' : 'Add VITE_MAPBOX_TOKEN to .env to enable map.'}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Coverage Flags */}
              <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
                <div className="bg-slate-800/40 border-b border-slate-800 px-5 py-3 flex items-center gap-2">
                  <AlertTriangle size={14} className="text-purple-500" />
                  <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Coverage Mapping</span>
                </div>
                <div className="p-5 flex flex-col gap-2">
                  <CoverageStatusRow label="Property" assessment={incident?.coverage_property} decision={decisions.find(d => d.coverage_line === 'property')} />
                  <CoverageStatusRow label="Equip Breakdown" assessment={incident?.coverage_equipment_breakdown} decision={decisions.find(d => d.coverage_line === 'equipment_breakdown')} />
                  <CoverageStatusRow label="Bus. Interruption" assessment={incident?.coverage_business_interruption} decision={decisions.find(d => d.coverage_line === 'business_interruption')} />
                  <CoverageStatusRow label="Flood Excl." assessment={incident?.coverage_flood} decision={decisions.find(d => d.coverage_line === 'flood')} />
                </div>
                {incident?.coverage_notes && (
                  <div className="mt-4 text-[11px] text-amber-300 leading-relaxed bg-amber-950/20 border border-amber-900/30 rounded-lg p-3">
                    <span className="font-bold">ADJUSTER NOTE:</span> {incident.coverage_notes}
                  </div>
                )}
              </div>

            {incident?.incident_type && incident.incident_type !== 'unknown' && (
              <RiskAnalysisPanel incidentType={incident.incident_type} />
            )}

            </div>
          </div>

          {/* Claim Documentation Package — prominent card */}
          {incident && (
            <div className="bg-gradient-to-r from-slate-900 to-slate-900/60 border border-cyan-900/40 rounded-xl overflow-hidden shadow-lg">
              <div className="px-5 py-4 border-b border-slate-800/60 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText size={14} className="text-cyan-400" />
                  <span className="text-[10px] font-bold text-slate-200 uppercase tracking-widest">
                    Claim Documentation Package
                  </span>
                  <span className="text-[9px] bg-green-950/50 text-green-400 border border-green-800/40 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">
                    Ready
                  </span>
                </div>
                <div className="text-[10px] text-slate-500">
                  {docs.filter(d => ['auto_collected','uploaded'].includes(d.status)).length} of {docs.length} docs collected
                </div>
              </div>

              <div className="p-5">
                <div className="grid grid-cols-2 gap-3 mb-5">
                  {[
                    { icon: '🔒', label: 'BTC price locked', value: `$${incident.btc_price_usd?.toLocaleString()}`, sub: 'CoinGecko · at declaration', color: 'border-amber-800/40 bg-amber-950/20' },
                    { icon: '⚡', label: 'Hash rate baseline', value: `${incident.hash_rate_baseline_ths} TH/s`, sub: 'Equipment inventory · 90-day avg', color: 'border-cyan-800/40 bg-cyan-950/20' },
                    { icon: '🌤', label: 'Weather conditions', value: incident.weather_data ? `${(incident.weather_data as any).temperature_c}°C · ${(incident.weather_data as any).wind_speed_kmh ?? '—'} km/h wind` : 'Captured', sub: 'Open-Meteo · at declaration', color: 'border-blue-800/40 bg-blue-950/20' },
                    { icon: '📋', label: 'ASIC inventory (SOV)', value: `${facility.asic_count_total} ASICs`, sub: `Est. value $${((facility.asic_count_total ?? 0) * 4800).toLocaleString()}`, color: 'border-slate-700/60 bg-slate-800/30' },
                    { icon: '📡', label: 'Incident declaration', value: new Date(incident.declared_at).toLocaleTimeString(), sub: 'Timestamped · immutable', color: 'border-green-800/40 bg-green-950/20' },
                    { icon: '🤖', label: 'AI triage log', value: `${messages?.length ?? 0} exchanges`, sub: 'Full conversation archived', color: 'border-violet-800/40 bg-violet-950/20' },
                  ].map((item) => (
                    <div key={item.label} className={`rounded-lg border px-3 py-2.5 ${item.color}`}>
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span style={{ fontSize: 12 }}>{item.icon}</span>
                        <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">{item.label}</div>
                      </div>
                      <div className="text-sm font-bold text-white">{item.value}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{item.sub}</div>
                    </div>
                  ))}
                </div>

                <FNOLExport
                  incident={incident}
                  docs={docs}
                  milestones={[]}
                  buttonLabel="⬇ Download Adjuster Packet (PDF)"
                  className="w-full py-3.5 bg-cyan-600 hover:bg-cyan-500 text-white border border-cyan-500 rounded-xl text-sm font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(6,182,212,0.2)] hover:shadow-[0_0_20px_rgba(6,182,212,0.35)]"
                />
                <div className="text-center text-[10px] text-slate-600 mt-2 uppercase tracking-widest font-semibold">
                  Generates a PDF with all claim data · share directly with adjuster
                </div>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT: Chat panel — fixed width, IDE-style */}
        <aside className="w-96 flex-shrink-0 flex flex-col border-l border-slate-800 bg-slate-900/40 backdrop-blur-md relative z-20">
          {/* Assistant Header */}
          <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/30 flex items-center justify-between font-mono">
            <div className="flex items-center gap-2.5">
              <div className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] animate-pulse" />
              <span className="text-[10px] font-bold text-slate-200 uppercase tracking-widest">AI Triage Assistant</span>
            </div>
            <div className="text-[9px] text-slate-600 uppercase tracking-widest font-bold bg-slate-950/50 px-2 py-1 rounded border border-slate-800">Operational</div>
          </div>

          {/* Messages Area — AI Chat only */}
          <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5">
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[90%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed shadow-sm ${msg.role === 'user'
                    ? 'bg-cyan-900/40 border border-cyan-800/60 text-cyan-50 rounded-br-none'
                    : 'bg-slate-800/80 border border-slate-700/60 text-slate-200 rounded-bl-none prose-invert'
                  }`}>
                  {msg.content}
                  <div className={`text-[9px] mt-1.5 opacity-40 font-bold uppercase tracking-widest ${msg.role === 'user' ? 'text-right' : 'text-left'}`}>
                    {msg.role === 'user' ? 'Operator' : 'Assistant'} · {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}

            {isTyping && (
              <div className="flex justify-start">
                <div className="bg-slate-800/80 border border-slate-700/50 rounded-2xl rounded-bl-none px-5 py-3.5 flex gap-1.5 items-center">
                  {[0, 150, 300].map(d => (
                    <div key={d} className="w-1.5 h-1.5 bg-cyan-500 rounded-full animate-bounce shadow-[0_0_5px_rgba(6,182,212,0.8)]" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input pinned to bottom */}
          {(
            <div className="p-4 bg-slate-950/40 border-t border-slate-800">
              <div className="relative group">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  placeholder="Detail damage, personnel, utilities..."
                  disabled={isTyping}
                  className="w-full bg-slate-900/80 border border-slate-700 rounded-xl pl-4 pr-12 py-3.5 text-sm text-slate-200 placeholder-slate-600 outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 group-hover:border-slate-600 transition-all disabled:opacity-50"
                />
                <button
                  onClick={() => handleSend()}
                  disabled={isTyping || !input.trim()}
                  className="absolute right-2 top-1.5 bottom-1.5 w-10 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:opacity-40 text-white rounded-lg flex items-center justify-center transition-all shadow-[0_0_10px_rgba(6,182,212,0.2)]"
                >
                  <Send size={16} />
                </button>
              </div>
              <div className="mt-3 flex justify-between items-center px-1 font-mono">
                <div className="text-[9px] text-slate-600 uppercase tracking-widest font-bold">Encrypted End-to-End</div>
                <div className="text-[9px] text-slate-600 uppercase tracking-widest font-bold">BTC Price: ${incident?.btc_price_usd?.toLocaleString()}</div>
              </div>
            </div>
          )}
        </aside>
      </main>
    </div>
    <DemoGuidePanel />
    </>
  );
}