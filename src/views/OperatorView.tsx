import { useState, useEffect, useRef } from 'react';
import { sendTriageMessage, generateOpeningMessage, type TriageMessage } from '../lib/gemini';
import {
  createIncident,
  updateIncident,
  saveMessage,
  getMessages,
  initDocumentChecklist,
  getDocuments,
  updateDocumentStatus,
  subscribeToDocuments,
  type Incident,
  type IncidentMessage,
  type IncidentDocument,
} from '../lib/supabase';
import { captureDeclarationData, calculateBiLoss } from '../lib/data';

// ============================================================
// Hardcoded demo facility — replace with a facility selector in prod
// ============================================================
const DEMO_FACILITY = {
  id: 'NV-SITE-3',
  name: 'Nevada Site 3',
  address: '4820 Industrial Pkwy, Henderson, NV 89002',
  policy: 'CRC-2024-BTC-00847',
  lat: 36.0395,
  lon: -114.9817,
  hashRateBaseline: 142.5,
  bittensorHotkey: '5HgCW...demo', // replace with real hotkey
};

// ============================================================
// Types
// ============================================================
type AppState = 'idle' | 'declaring' | 'triaging' | 'complete';

// ============================================================
// Helpers
// ============================================================
function StatusDot({ status }: { status: IncidentDocument['status'] }) {
  const colors: Record<string, string> = {
    auto_collected: 'bg-green-500',
    uploaded: 'bg-green-500',
    pending: 'bg-amber-400',
    missing: 'bg-red-400',
  };
  return <span className={`inline-block w-2 h-2 rounded-full flex-shrink-0 mt-1.5 ${colors[status] ?? 'bg-gray-400'}`} />;
}

function CoverageChip({ label, value }: { label: string; value: string }) {
  const styles: Record<string, string> = {
    applies: 'bg-green-50 text-green-800 border border-green-200',
    review: 'bg-amber-50 text-amber-800 border border-amber-200',
    excluded: 'bg-red-50 text-red-800 border border-red-200',
    unknown: 'bg-gray-100 text-gray-500 border border-gray-200',
  };
  return (
    <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${styles[value] ?? styles.unknown}`}>
      {label}: {value}
    </span>
  );
}

// ============================================================
// Main Component
// ============================================================
export default function OperatorView() {
  const [appState, setAppState] = useState<AppState>('idle');
  const [incident, setIncident] = useState<Incident | null>(null);
  const [messages, setMessages] = useState<TriageMessage[]>([]);
  const [docs, setDocs] = useState<IncidentDocument[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [biLossAccum, setBiLossAccum] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatHistoryRef = useRef<TriageMessage[]>([]);
  const incidentRef = useRef<Incident | null>(null);

  // Keep ref in sync
  useEffect(() => { chatHistoryRef.current = messages; }, [messages]);
  useEffect(() => { incidentRef.current = incident; }, [incident]);

  // Elapsed timer
  useEffect(() => {
    if (appState !== 'triaging') return;
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [appState]);

  // BI loss accumulator (ticks every 30s)
  useEffect(() => {
    if (!incident?.bi_loss_per_hour_usd) return;
    const rate = incident.bi_loss_per_hour_usd / 3600; // per second
    const timer = setInterval(() => {
      setBiLossAccum((prev) => prev + rate * 30);
    }, 30_000);
    return () => clearInterval(timer);
  }, [incident?.bi_loss_per_hour_usd]);

  // Subscribe to document updates (realtime from other views)
  useEffect(() => {
    if (!incident?.id) return;
    const sub = subscribeToDocuments(incident.id, (updatedDoc) => {
      setDocs((prev) =>
        prev.map((d) => (d.doc_type === updatedDoc.doc_type ? updatedDoc : d))
      );
    });
    return () => { sub.unsubscribe(); };
  }, [incident?.id]);

  // Auto-scroll chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600).toString().padStart(2, '0');
    const m = Math.floor((secs % 3600) / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${h}:${m}:${s}`;
  };

  // ============================================================
  // Declare incident
  // ============================================================
  const handleDeclare = async () => {
    setAppState('declaring');
    try {
      // 1. Create incident record
      const inc = await createIncident(
        DEMO_FACILITY.id,
        DEMO_FACILITY.name,
        DEMO_FACILITY.address,
        DEMO_FACILITY.policy
      );

      // 2. Capture all auto-collected data concurrently
      const data = await captureDeclarationData(
        DEMO_FACILITY.lat,
        DEMO_FACILITY.lon,
        DEMO_FACILITY.hashRateBaseline,
        DEMO_FACILITY.bittensorHotkey
      );

      // 3. Update incident with captured data
      await updateIncident(inc.id, {
        btc_price_usd: data.btcPriceUsd,
        hash_rate_baseline_ths: DEMO_FACILITY.hashRateBaseline,
        weather_data: data.weather ?? undefined,
        bittensor_state: data.bittensorState ?? undefined,
        bi_loss_per_hour_usd: data.biCalculation?.bi_loss_per_hour_usd,
      });

      const updatedInc = { ...inc, ...data, bi_loss_per_hour_usd: data.biCalculation?.bi_loss_per_hour_usd };
      setIncident(updatedInc as unknown as Incident);

      // 4. Update doc statuses for auto-collected items
      await initDocumentChecklist(inc.id, 'unknown');
      await updateDocumentStatus(inc.id, 'btc_price', 'auto_collected', { usd: data.btcPriceUsd, source: 'coingecko' });
      if (data.weather) await updateDocumentStatus(inc.id, 'weather', 'auto_collected', data.weather as Record<string, unknown>);
      if (data.bittensorState) await updateDocumentStatus(inc.id, 'bittensor_state', 'auto_collected', data.bittensorState as Record<string, unknown>);

      const docList = await getDocuments(inc.id);
      setDocs(docList);

      // 5. Generate AI opening message
      const opening = await generateOpeningMessage(DEMO_FACILITY.name);
      const aiMsg: TriageMessage = { role: 'assistant', content: opening };
      setMessages([aiMsg]);
      await saveMessage(inc.id, 'assistant', opening);

      setAppState('triaging');
    } catch (err) {
      console.error('Declaration failed:', err);
      setAppState('idle');
    }
  };

  // ============================================================
  // Send message
  // ============================================================
  const handleSend = async () => {
    if (!input.trim() || !incident || isTyping) return;
    const userMsg: TriageMessage = { role: 'user', content: input.trim() };
    setMessages((prev) => [...prev, userMsg]);
    await saveMessage(incident.id, 'user', userMsg.content);
    setInput('');
    setIsTyping(true);

    try {
      const { message, extractedFields } = await sendTriageMessage(
        chatHistoryRef.current,
        userMsg.content,
        {
          facilityName: DEMO_FACILITY.name,
          btcPrice: incident.btc_price_usd ?? 67000,
          hashRateBaseline: DEMO_FACILITY.hashRateBaseline,
          incidentType: incident.incident_type ?? undefined,
          elapsedMinutes: Math.floor(elapsedSeconds / 60),
        }
      );

      const aiMsg: TriageMessage = { role: 'assistant', content: message };
      setMessages((prev) => [...prev, aiMsg]);
      await saveMessage(incident.id, 'assistant', message, extractedFields as Record<string, unknown>);

      // Merge extracted fields back into incident
      if (Object.keys(extractedFields).length > 0) {
        await updateIncident(incident.id, extractedFields as Partial<Incident>);
        setIncident((prev) => prev ? { ...prev, ...extractedFields } : prev);

        // If we just got the incident type, initialize type-specific docs
        if (extractedFields.incident_type && !incident.incident_type) {
          await initDocumentChecklist(incident.id, extractedFields.incident_type as string);
          const refreshedDocs = await getDocuments(incident.id);
          setDocs(refreshedDocs);

          // Recalculate BI with known incident type
          const bi = calculateBiLoss(
            DEMO_FACILITY.hashRateBaseline,
            incident.btc_price_usd ?? 67000,
            extractedFields.incident_type as string
          );
          await updateIncident(incident.id, {
            bi_loss_per_hour_usd: bi.bi_loss_per_hour_usd,
            estimated_recovery_days_min: bi.recovery_days_min,
            estimated_recovery_days_max: bi.recovery_days_max,
          });
          setIncident((prev) =>
            prev ? { ...prev, bi_loss_per_hour_usd: bi.bi_loss_per_hour_usd } : prev
          );
        }
      }
    } finally {
      setIsTyping(false);
    }
  };

  // Quick-reply buttons (populated dynamically based on AI's last question)
  const quickReplies = ['Fire / smoke', 'Water / flood', 'Power outage', 'Cooling failure', 'Equipment failure'];
  const showQuickReplies = messages.length === 1; // only on first AI message

  const docsDone = docs.filter((d) => d.status === 'auto_collected' || d.status === 'uploaded').length;
  const docsTotal = docs.length;

  // ============================================================
  // Render
  // ============================================================

  if (appState === 'idle') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="max-w-md w-full bg-white border border-gray-200 rounded-2xl p-8 text-center shadow-sm">
          <div className="w-12 h-12 bg-red-50 border border-red-100 rounded-xl flex items-center justify-center mx-auto mb-4">
            <span className="text-2xl">⚡</span>
          </div>
          <h1 className="text-xl font-medium text-gray-900 mb-2">IncidentIQ</h1>
          <p className="text-sm text-gray-500 mb-1">{DEMO_FACILITY.name}</p>
          <p className="text-xs text-gray-400 mb-6">{DEMO_FACILITY.policy}</p>
          <button
            onClick={handleDeclare}
            className="w-full py-3 bg-red-500 hover:bg-red-600 text-white rounded-xl font-medium text-sm transition-colors"
          >
            Declare Incident
          </button>
          <p className="text-xs text-gray-400 mt-3">
            This will auto-capture BTC price, hash rate baseline, weather, and Bittensor state.
          </p>
        </div>
      </div>
    );
  }

  if (appState === 'declaring') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-red-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-gray-600">Capturing incident data...</p>
          <p className="text-xs text-gray-400 mt-1">BTC price · Hash rate · Weather · Bittensor state</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
          <span className="text-sm font-medium text-gray-900">INCIDENT ACTIVE</span>
          <span className="text-sm text-gray-400 font-mono">{formatTime(elapsedSeconds)}</span>
        </div>
        <div className="flex items-center gap-4 text-xs text-gray-500">
          {incident?.btc_price_usd && (
            <span>BTC ${incident.btc_price_usd.toLocaleString()}</span>
          )}
          {incident?.bi_loss_per_hour_usd && (
            <span className="text-red-500 font-medium">
              −${(incident.bi_loss_per_hour_usd + biLossAccum / elapsedSeconds * 3600).toFixed(0)}/hr
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden max-w-6xl mx-auto w-full p-4 gap-4">
        {/* Chat panel */}
        <div className="flex-1 flex flex-col bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-blue-500 text-white rounded-br-sm'
                      : 'bg-gray-100 text-gray-900 rounded-bl-sm'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}

            {showQuickReplies && (
              <div className="flex flex-wrap gap-2 mt-2">
                {quickReplies.map((r) => (
                  <button
                    key={r}
                    onClick={() => { setInput(r); }}
                    className="text-xs px-3 py-1.5 border border-gray-200 rounded-full text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}

            {isTyping && (
              <div className="flex justify-start">
                <div className="bg-gray-100 rounded-2xl rounded-bl-sm px-4 py-3 flex gap-1">
                  {[0, 150, 300].map((d) => (
                    <div
                      key={d}
                      className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce"
                      style={{ animationDelay: `${d}ms` }}
                    />
                  ))}
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="border-t border-gray-100 p-3 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Describe what's happening..."
              className="flex-1 text-sm border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:border-blue-300"
              disabled={isTyping}
            />
            <button
              onClick={handleSend}
              disabled={isTyping || !input.trim()}
              className="px-4 py-2.5 bg-gray-900 text-white text-sm rounded-xl disabled:opacity-40 hover:bg-gray-800 transition-colors"
            >
              Send
            </button>
          </div>
        </div>

        {/* Right panel: docs + coverage */}
        <div className="w-80 flex flex-col gap-4 overflow-y-auto">
          {/* Doc checklist */}
          <div className="bg-white border border-gray-200 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Documentation</span>
              <span className="text-xs text-gray-400">{docsDone}/{docsTotal}</span>
            </div>
            <div className="space-y-2.5">
              {docs.sort((a, b) => a.priority - b.priority).map((doc) => (
                <div key={doc.doc_type} className="flex gap-2.5">
                  <StatusDot status={doc.status} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-gray-900 leading-snug">{doc.label}</div>
                    {doc.status === 'missing' && doc.instructions && (
                      <div className="text-xs text-gray-400 mt-0.5 leading-snug">{doc.instructions.slice(0, 80)}...</div>
                    )}
                    {doc.status === 'auto_collected' && (
                      <div className="text-xs text-green-600 mt-0.5">Auto-collected · {doc.source}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Coverage flags */}
          {incident?.incident_type && (
            <div className="bg-white border border-gray-200 rounded-2xl p-4">
              <span className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-3">Coverage mapping</span>
              <div className="flex flex-wrap gap-1.5">
                <CoverageChip label="Property" value={incident.coverage_property} />
                <CoverageChip label="Equip. Breakdown" value={incident.coverage_equipment_breakdown} />
                <CoverageChip label="BI" value={incident.coverage_business_interruption} />
                <CoverageChip label="Flood" value={incident.coverage_flood} />
              </div>
              {incident.coverage_notes && (
                <p className="text-xs text-amber-700 mt-2 bg-amber-50 rounded-lg p-2">⚠ {incident.coverage_notes}</p>
              )}
            </div>
          )}

          {/* BI accumulation */}
          {incident?.bi_loss_per_hour_usd && (
            <div className="bg-red-50 border border-red-100 rounded-2xl p-4">
              <span className="text-xs font-medium text-red-600 uppercase tracking-wider block mb-2">Business interruption loss</span>
              <div className="text-2xl font-medium text-red-700">
                ${Math.round(incident.bi_loss_per_hour_usd * elapsedSeconds / 3600 + biLossAccum).toLocaleString()}
              </div>
              <div className="text-xs text-red-500 mt-1">
                ${Math.round(incident.bi_loss_per_hour_usd).toLocaleString()}/hr · {formatTime(elapsedSeconds)} elapsed
              </div>
              {incident.estimated_recovery_days_min && (
                <div className="text-xs text-red-500 mt-1">
                  Est. recovery: {incident.estimated_recovery_days_min}–{incident.estimated_recovery_days_max} days
                </div>
              )}
            </div>
          )}

          {/* Share link for insurer/CRC */}
          {incident && (
            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4">
              <span className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-2">Share with</span>
              <div className="space-y-1.5">
                <a
                  href={`/insurer?incident=${incident.id}`}
                  target="_blank"
                  className="block text-xs text-blue-600 hover:underline"
                >
                  → Alera / Insurer view ↗
                </a>
                <a
                  href={`/crc?incident=${incident.id}`}
                  target="_blank"
                  className="block text-xs text-blue-600 hover:underline"
                >
                  → CRC Restoration view ↗
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
