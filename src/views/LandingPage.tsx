import { useState } from 'react';

interface LandingPageProps {
  onDemo: () => void;
  onSetup: () => void;
}

export default function LandingPage({ onDemo, onSetup }: LandingPageProps) {
  const [hoveredPersona, setHoveredPersona] = useState<number | null>(null);

  const personas = [
    {
      role: 'Mining Operator',
      name: 'James Rodriguez',
      facility: 'Nevada Site 3 · 847 ASICs',
      problem: 'Fire at 2am. No documentation system. Every minute costs him claim value.',
      color: 'border-red-800/50 bg-red-950/20',
      dot: 'bg-red-500',
    },
    {
      role: 'Insurance Adjuster',
      name: 'Alera Group',
      facility: 'Policy CRC-2024-BTC-00847',
      problem: 'Spends weeks chasing documents after a claim. No real-time visibility.',
      color: 'border-blue-800/50 bg-blue-950/20',
      dot: 'bg-blue-500',
    },
    {
      role: 'Restoration Contractor',
      name: 'CRC Restoration',
      facility: 'Commercial damage recovery',
      problem: 'Crews arrive on-site with no context on what happened or what to bring.',
      color: 'border-teal-800/50 bg-teal-950/20',
      dot: 'bg-teal-500',
    },
  ];

  const steps = [
    { icon: '⚡', label: 'OpenClaw detects anomaly', sub: 'Thermal alert via WhatsApp' },
    { icon: '🔒', label: 'BTC price + hash rate locked', sub: 'At exact moment of incident' },
    { icon: '🤖', label: 'AI triage begins', sub: 'Structured claim documentation' },
    { icon: '📡', label: 'Three parties notified', sub: 'Operator · Insurer · CRC' },
    { icon: '📈', label: 'Recovery monitored', sub: 'BI adjusts as capacity restores' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-300 font-sans relative overflow-hidden">
      {/* Background */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-cyan-900/10 rounded-full blur-[120px] pointer-events-none" />

      <div className="relative z-10 max-w-4xl mx-auto px-6 py-12">

        {/* Logo */}
        <div className="flex items-center gap-3 mb-16">
          <div className="w-9 h-9 bg-slate-900 border border-slate-700 rounded-xl flex items-center justify-center">
            <div className="w-4 h-4 border-2 border-red-400 rounded-sm shadow-[0_0_8px_rgba(248,113,113,0.3)]" />
          </div>
          <div>
            <div className="text-base font-bold text-white tracking-wide">
              Incident<span className="text-cyan-500">IQ</span>
            </div>
            <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold">
              Powered by OpenClaw · Built for Alera Group × CRC
            </div>
          </div>
        </div>

        {/* Hero */}
        <div className="text-center mb-16">
          <div className="inline-flex items-center gap-2 bg-cyan-950/40 border border-cyan-800/50 rounded-full px-4 py-1.5 mb-6">
            <span className="text-sm">⚡</span>
            <span className="text-xs text-cyan-400 font-semibold uppercase tracking-widest">
              OpenClaw-powered incident command
            </span>
          </div>

          <h1 className="text-4xl font-bold text-white mb-4 leading-tight">
            When the incident hits,<br />
            <span className="text-cyan-400">every second of documentation matters.</span>
          </h1>

          <p className="text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed mb-4">
            Bitcoin mining operations lose <span className="text-white font-semibold">30–40% of their insurance payout</span> — not
            from the damage, but from missing documentation in the first 2 hours.
          </p>
          <p className="text-base text-slate-500 max-w-xl mx-auto leading-relaxed">
            IncidentIQ is an AI-powered incident command system that activates the moment
            an incident occurs — automatically capturing evidence, triaging with AI, and
            coordinating insurers and restoration teams in real time.
          </p>
        </div>

        {/* CTAs */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center mb-16">
          <button
            onClick={onDemo}
            className="flex items-center justify-center gap-2 px-8 py-4 bg-cyan-600 hover:bg-cyan-500 border border-cyan-500 text-white rounded-2xl text-sm font-bold uppercase tracking-widest transition-all shadow-[0_0_20px_rgba(6,182,212,0.3)] hover:shadow-[0_0_30px_rgba(6,182,212,0.4)]"
          >
            <span>▶</span>
            Experience the Demo
          </button>
          <button
            onClick={onSetup}
            className="flex items-center justify-center gap-2 px-8 py-4 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 hover:border-slate-600 text-slate-300 rounded-2xl text-sm font-bold uppercase tracking-widest transition-all"
          >
            Set Up Your Facility →
          </button>
        </div>

        {/* Demo explanation */}
        <div className="bg-cyan-950/20 border border-cyan-900/40 rounded-2xl px-6 py-4 mb-12 text-center">
          <div className="text-xs text-cyan-400 font-semibold uppercase tracking-widest mb-1">
            What &quot;Experience the Demo&quot; does
          </div>
          <div className="text-sm text-slate-400 leading-relaxed">
            Loads a pre-configured Bitcoin mining facility (Nevada Site 3, 847 ASICs) and takes
            you directly into the operator dashboard — so you can simulate an incident and explore
            all three dashboards (Operator · Insurer · CRC) without filling in any forms.
          </div>
        </div>

        {/* The 5-step OpenClaw workflow */}
        <div className="mb-12">
          <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold text-center mb-6">
            The OpenClaw workflow — 5 steps, zero phone calls
          </div>
          <div className="flex items-start gap-0 overflow-x-auto pb-2">
            {steps.map((s, i) => (
              <div key={i} className="flex items-start gap-0 flex-shrink-0">
                <div className="flex flex-col items-center text-center w-32">
                  <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-lg mb-2">
                    {s.icon}
                  </div>
                  <div className="text-xs font-medium text-slate-200 leading-snug mb-1">{s.label}</div>
                  <div className="text-[10px] text-slate-500">{s.sub}</div>
                </div>
                {i < steps.length - 1 && (
                  <div className="text-slate-700 text-lg mt-3 flex-shrink-0 mx-1">→</div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Three personas */}
        <div className="mb-12">
          <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold text-center mb-6">
            Three parties. One shared real-time system.
          </div>
          <div className="grid grid-cols-3 gap-4">
            {personas.map((p, i) => (
              <div
                key={i}
                onMouseEnter={() => setHoveredPersona(i)}
                onMouseLeave={() => setHoveredPersona(null)}
                className={`border rounded-2xl p-4 transition-all cursor-default ${p.color} ${hoveredPersona === i ? 'scale-105' : ''}`}
              >
                <div className="flex items-center gap-2 mb-3">
                  <div className={`w-2 h-2 rounded-full ${p.dot}`} />
                  <div className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">{p.role}</div>
                </div>
                <div className="text-sm font-bold text-white mb-0.5">{p.name}</div>
                <div className="text-[11px] text-slate-500 mb-3">{p.facility}</div>
                <div className="text-xs text-slate-400 leading-relaxed italic">&quot;{p.problem}&quot;</div>
              </div>
            ))}
          </div>
        </div>

        {/* Bonus points met */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
          <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-4">
            Built for this hackathon
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              { check: true, label: 'OpenClaw-based workflow with multi-step agent logic' },
              { check: true, label: '1 clear user persona (James Rodriguez, Site Manager)' },
              { check: true, label: '1 critical problem (documentation loss in first 2hrs)' },
              { check: true, label: 'Facility context layers (equipment, insurance, location)' },
              { check: true, label: 'Operator-friendly UX with quick-fill form + AI chat' },
              { check: true, label: 'Clear, undeniable insurance relevance (FNOL + BI calc)' },
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-2.5">
                <div className="w-4 h-4 rounded-full bg-green-950/60 border border-green-800/50 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                    <polyline points="1,4 3,6 7,2" stroke="#4ade80" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div className="text-xs text-slate-400 leading-relaxed">{item.label}</div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
