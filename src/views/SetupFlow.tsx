import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN ?? '';

const DEMO_FACILITY_DATA = {
    facilityId: 'NV-SITE-3',
    name: 'Nevada Site 3',
    address: '4820 Industrial Pkwy, Henderson, NV 89002',
    lat: 36.0395,
    lon: -114.9817,
    timezone: 'America/Los_Angeles',
};

const DEMO_EQUIPMENT: EquipmentRow[] = [
    { id: '1', model: 'Antminer S21 Pro', quantity: 234, hash_rate_ths_per_unit: 234, unit_value_usd: 6200, purchase_date: '2024-03-01' },
    { id: '2', model: 'Antminer S19 XP', quantity: 613, hash_rate_ths_per_unit: 140, unit_value_usd: 4100, purchase_date: '2023-06-15' },
];

const DEMO_INSURANCE = {
    policyNumber: 'CRC-2024-BTC-00847',
    broker: 'Alera Group',
    propertyLimit: '12000000',
    biLimit: '8500000',
    renewal: '2026-01-15',
};

export interface OperatorProfile {
    id: string; name: string; role: string; company: string; phone: string;
    session_token: string; default_facility_id?: string;
}

export interface FacilitySetup {
    id: string; facility_id: string; name: string; address: string;
    lat: number; lon: number; timezone: string; policy_number: string;
    broker_name: string; property_limit_usd: number; bi_limit_usd: number;
    policy_renewal_date: string; hash_rate_baseline_ths: number;
    asic_count_total: number; status: string; pool_api_key?: string; pool_provider?: string;
}

export interface EquipmentRow {
    id: string; model: string; quantity: number;
    hash_rate_ths_per_unit: number; unit_value_usd: number; purchase_date?: string;
}

const SESSION_KEY = 'incidentiq_session';
export function generateToken() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
export function saveSession(profile: OperatorProfile, facility: FacilitySetup) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ profile, facility }));
}
export function loadSession(): { profile: OperatorProfile; facility: FacilitySetup } | null {
    try { const r = localStorage.getItem(SESSION_KEY); return r ? JSON.parse(r) : null; } catch { return null; }
}
export function clearSession() { localStorage.removeItem(SESSION_KEY); }

function Label({ children }: { children: React.ReactNode }) {
    return <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-1.5">{children}</div>;
}

function Input({ value, onChange, placeholder, type = 'text', readOnly }: {
    value: string; onChange?: (v: string) => void; placeholder?: string; type?: string; readOnly?: boolean;
}) {
    return (
        <input type={type} value={value} onChange={(e) => onChange?.(e.target.value)}
            placeholder={placeholder} readOnly={readOnly}
            className={`w-full text-sm border border-slate-700 rounded-lg px-4 py-3 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all placeholder-slate-600 ${readOnly ? 'bg-slate-900/50 text-slate-500' : 'bg-slate-950 text-slate-200'}`} />
    );
}

function ProgressBar({ step, total }: { step: number; total: number }) {
    return (
        <div className="h-1 bg-slate-800/80 rounded-full overflow-hidden mb-6">
            <div className="h-full bg-cyan-500 rounded-full transition-all duration-500 shadow-[0_0_10px_rgba(6,182,212,0.6)]" style={{ width: `${(step / total) * 100}%` }} />
        </div>
    );
}



// ---- Step 1 ----
function StepOperator({ onNext }: { onNext: (d: { name: string; role: string; company: string; phone: string }) => void }) {
    const [name, setName] = useState('');
    const [role, setRole] = useState('');
    const [company, setCompany] = useState('');
    const [phone, setPhone] = useState('');
    return (
        <div>
            <ProgressBar step={1} total={3} />
            <div className="flex items-center justify-between mb-2">
                <div className="text-[10px] uppercase tracking-widest font-semibold text-slate-500">Step 1 of 3</div>
                <button onClick={() => { setName('James Rodriguez'); setRole('Site Manager'); setCompany('NV Mining Corp'); setPhone('+1 702 555 0198'); }} className="text-xs text-cyan-500/70 hover:text-cyan-400 transition-colors underline-offset-4 hover:underline">
                    Fill demo data
                </button>
            </div>
            <h2 className="text-xl font-medium text-white tracking-wide mb-2">Welcome to IncidentIQ</h2>
            <p className="text-sm text-slate-400 mb-8 leading-relaxed">Tell us about yourself — your name appears in all incident reports.</p>
            <div className="grid grid-cols-2 gap-4 mb-4">
                <div><Label>Your name</Label><Input value={name} onChange={setName} placeholder="James Rodriguez" /></div>
                <div>
                    <Label>Role</Label>
                    <select value={role} onChange={(e) => setRole(e.target.value)}
                        className="w-full text-sm border border-slate-700 rounded-lg px-4 py-3 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all bg-slate-950 text-slate-200">
                        <option value="">Select role...</option>
                        {['Site Manager', 'Operations Lead', 'Facility Owner', 'Safety Officer', 'Other'].map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                </div>
            </div>
            <div className="grid grid-cols-2 gap-4 mb-8">
                <div><Label>Company</Label><Input value={company} onChange={setCompany} placeholder="NV Mining Corp" /></div>
                <div><Label>Phone (for alerts)</Label><Input value={phone} onChange={setPhone} placeholder="+1 702 555 0198" type="tel" /></div>
            </div>
            <button onClick={() => name && onNext({ name, role, company, phone })} disabled={!name}
                className="w-full py-3.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:border-slate-700 text-white rounded-xl text-sm font-medium transition-all shadow-[0_0_15px_rgba(6,182,212,0.25)] hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] disabled:shadow-none border border-cyan-500">
                Continue →
            </button>
        </div>
    );
}

// ---- Mapbox picker (Static Images API — no WebGL required) ----
interface MapPickerProps { lat: number; lon: number; onLocationChange: (lat: number, lon: number, address: string) => void; }

interface GeoFeature { place_name: string; geometry: { coordinates: [number, number] }; }

function MapPicker({ lat, lon, onLocationChange }: MapPickerProps) {
    const [search, setSearch] = useState('');
    const [suggestions, setSuggestions] = useState<GeoFeature[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [loading, setLoading] = useState(false);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Static map image URL — pure img tag, zero WebGL
    const staticMapUrl = lat && lon && MAPBOX_TOKEN
        ? `https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/` +
        `pin-l+e24b4a(${lon},${lat})/${lon},${lat},13,0/640x280@2x` +
        `?access_token=${MAPBOX_TOKEN}&logo=false&attribution=false`
        : null;

    // Autocomplete suggestions as user types
    useEffect(() => {
        if (!MAPBOX_TOKEN || search.length < 3) { setSuggestions([]); setShowSuggestions(false); return; }
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(async () => {
            try {
                const res = await fetch(
                    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(search)}.json` +
                    `?access_token=${MAPBOX_TOKEN}&types=address,place&country=us&autocomplete=true&limit=5`
                );
                const data = await res.json();
                setSuggestions(data.features ?? []);
                setShowSuggestions(true);
            } catch { setSuggestions([]); }
        }, 350);
        return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
    }, [search]);

    const handleSelect = (feature: GeoFeature) => {
        const [lg, lt] = feature.geometry.coordinates;
        setSearch(feature.place_name);
        setSuggestions([]);
        setShowSuggestions(false);
        onLocationChange(lt, lg, feature.place_name);
    };

    const handleSearchSubmit = async () => {
        if (!MAPBOX_TOKEN || !search.trim()) return;
        setLoading(true);
        try {
            const res = await fetch(
                `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(search)}.json` +
                `?access_token=${MAPBOX_TOKEN}&types=address,place&country=us&limit=1`
            );
            const data = await res.json();
            const f = data.features?.[0];
            if (f) handleSelect(f);
        } finally { setLoading(false); }
    };

    if (!MAPBOX_TOKEN) {
        return (
            <div className="bg-amber-950/30 border border-amber-900/50 rounded-xl p-5 mb-6">
                <div className="text-xs text-amber-400 mb-4">
                    Add <code className="bg-amber-900/50 px-1.5 py-0.5 rounded border border-amber-500/20">VITE_MAPBOX_TOKEN</code> to .env to enable address search. Enter coordinates manually:
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div><Label>Latitude</Label><Input value={lat ? lat.toString() : ''} onChange={(v) => onLocationChange(parseFloat(v) || 0, lon, '')} placeholder="36.0395" /></div>
                    <div><Label>Longitude</Label><Input value={lon ? lon.toString() : ''} onChange={(v) => onLocationChange(lat, parseFloat(v) || 0, '')} placeholder="-114.9817" /></div>
                </div>
            </div>
        );
    }

    return (
        <div className="mb-6">
            {/* Search with autocomplete */}
            <div className="relative mb-3">
                <div className="flex gap-3">
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { setShowSuggestions(false); handleSearchSubmit(); } if (e.key === 'Escape') setShowSuggestions(false); }}
                        onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                        placeholder="Search facility address..."
                        className="flex-1 text-sm border border-slate-700 rounded-lg px-4 py-3 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all bg-slate-950 text-slate-200 placeholder-slate-600"
                    />
                    <button
                        onClick={handleSearchSubmit}
                        disabled={loading || !search.trim()}
                        className="px-6 py-3 bg-slate-800 border border-slate-700 hover:border-cyan-500/50 hover:bg-cyan-950/30 text-white text-sm font-medium rounded-lg disabled:opacity-40 transition-colors"
                    >
                        {loading ? '...' : 'Search'}
                    </button>
                </div>

                {/* Autocomplete dropdown */}
                {showSuggestions && suggestions.length > 0 && (
                    <div className="absolute top-full left-0 right-16 mt-1 bg-slate-900 border border-slate-700 rounded-xl overflow-hidden shadow-2xl z-50">
                        {suggestions.map((f, i) => (
                            <button
                                key={i}
                                onClick={() => handleSelect(f)}
                                className="w-full text-left px-4 py-3 text-sm text-slate-300 hover:bg-slate-800 hover:text-cyan-400 transition-colors border-b border-slate-800 last:border-0"
                            >
                                {f.place_name}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Static map image — no WebGL, works everywhere */}
            <div className="relative w-full rounded-xl overflow-hidden border border-slate-700/50 shadow-lg bg-slate-800" style={{ height: 280 }}>
                {staticMapUrl ? (
                    <img
                        src={staticMapUrl}
                        alt="Facility location map"
                        className="w-full h-full object-cover"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-slate-600">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
                            <circle cx="12" cy="9" r="2.5" />
                        </svg>
                        <div className="text-xs text-center leading-relaxed">
                            Search an address above<br />to pin your facility location
                        </div>
                    </div>
                )}
            </div>
            <div className="text-[10px] text-slate-500 mt-2 tracking-widest uppercase font-semibold">
                {lat && lon ? `Pinned at ${lat.toFixed(5)}, ${lon.toFixed(5)}` : 'Search an address to set location'}
            </div>
        </div>
    );
}

// ---- Step 2 ----
interface FacilityData { facilityId: string; name: string; address: string; lat: number; lon: number; timezone: string; poolApiKey: string; poolProvider: string; }

function StepFacility({ onNext, onBack }: { onNext: (d: FacilityData) => void; onBack: () => void; }) {
    const [facilityId, setFacilityId] = useState('');
    const [name, setName] = useState('');
    const [address, setAddress] = useState('');
    const [lat, setLat] = useState(0);
    const [lon, setLon] = useState(0);
    const [timezone, setTimezone] = useState('America/Los_Angeles');
    const [poolApiKey, setPoolApiKey] = useState('');
    const [poolProvider, setPoolProvider] = useState('Foundry');

    const loadDemo = () => {
        setFacilityId(DEMO_FACILITY_DATA.facilityId);
        setName(DEMO_FACILITY_DATA.name);
        setAddress(DEMO_FACILITY_DATA.address);
        setLat(DEMO_FACILITY_DATA.lat);
        setLon(DEMO_FACILITY_DATA.lon);
        setTimezone(DEMO_FACILITY_DATA.timezone);
        setPoolApiKey('');
        setPoolProvider('Foundry');
    };

    const valid = facilityId && name && address;

    return (
        <div>
            <ProgressBar step={2} total={3} />
            <div className="flex items-center justify-between mb-2">
                <div className="text-[10px] uppercase tracking-widest font-semibold text-slate-500">Step 2 of 3</div>
                <button onClick={loadDemo} className="text-xs text-cyan-500/70 hover:text-cyan-400 transition-colors underline-offset-4 hover:underline">
                    Fill demo data
                </button>
            </div>
            <h2 className="text-xl font-medium text-white tracking-wide mb-2">Facility location</h2>
            <p className="text-sm text-slate-400 mb-8 leading-relaxed">Pin your facility on the map — we auto-capture weather at this location when an incident is declared.</p>

            <MapPicker lat={lat} lon={lon} onLocationChange={(lt, lg, addr) => { setLat(lt); setLon(lg); if (addr) setAddress(addr); }} />

            <div className="grid grid-cols-2 gap-4 mb-4">
                <div><Label>Facility name</Label><Input value={name} onChange={setName} placeholder="Nevada Site 3" /></div>
                <div><Label>Facility ID</Label><Input value={facilityId} onChange={setFacilityId} placeholder="NV-SITE-3" /></div>
            </div>
            <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="col-span-2">
                    <Label>Address <span className="normal-case text-slate-500">(auto-filled from map)</span></Label>
                    <Input value={address} onChange={setAddress} placeholder="Click map to auto-fill..." />
                </div>
                <div>
                    <Label>Timezone</Label>
                    <select value={timezone} onChange={(e) => setTimezone(e.target.value)}
                        className="w-full text-sm border border-slate-700 rounded-lg px-4 py-3 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all bg-slate-950 text-slate-200">
                        <option value="America/Los_Angeles">Pacific (PT)</option>
                        <option value="America/Denver">Mountain (MT)</option>
                        <option value="America/Chicago">Central (CT)</option>
                        <option value="America/New_York">Eastern (ET)</option>
                        <option value="America/Anchorage">Alaska</option>
                    </select>
                </div>
            </div>

            {lat !== 0 && (
                <div className="flex items-center gap-3 p-4 bg-green-950/30 border border-green-900/50 rounded-xl mb-6 shadow-inner">
                    <div className="w-2.5 h-2.5 rounded-full bg-green-500 flex-shrink-0 shadow-[0_0_8px_rgba(34,197,94,0.6)]" />
                    <div className="text-xs text-green-400 leading-relaxed max-w-[90%]">
                        Location pinned at <span className="font-medium text-green-300">{lat.toFixed(5)}, {lon.toFixed(5)}</span> — weather will be auto-captured here at incident declaration.
                    </div>
                </div>
            )}

            <div className="border-t border-slate-800/80 pt-6 mb-8">
                <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-4 flex items-center gap-2">
                    Mining pool connection <span className="normal-case text-slate-600 font-normal">(/optional/)</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div><Label>Mining pool API key</Label><Input value={poolApiKey} onChange={setPoolApiKey} placeholder="Paste API key or token..." /></div>
                    <div>
                        <Label>Pool provider</Label>
                        <select value={poolProvider} onChange={(e) => setPoolProvider(e.target.value)}
                            className="w-full text-sm border border-slate-700 rounded-lg px-4 py-3 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all bg-slate-950 text-slate-200">
                            <option value="Foundry">Foundry USA</option>
                            <option value="Braiins">Braiins Pool</option>
                            <option value="ViaBTC">ViaBTC</option>
                            <option value="F2Pool">F2Pool</option>
                            <option value="AntPool">AntPool</option>
                            <option value="Other">Other</option>
                        </select>
                    </div>
                </div>
                <p className="text-xs text-slate-500 mt-3 italic">Connect your pool to automate 90-day hash rate history collection (required for BI claims).</p>
            </div>

            <div className="flex gap-4">
                <button onClick={onBack} className="px-6 py-3.5 border border-slate-700 rounded-xl text-sm text-slate-400 hover:bg-slate-800 hover:text-slate-300 hover:border-slate-600 transition-colors">← Back</button>
                <button onClick={() => valid && onNext({ facilityId, name, address, lat, lon, timezone, poolApiKey, poolProvider })} disabled={!valid}
                    className="flex-1 py-3.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:border-slate-700 text-white rounded-xl text-sm font-medium transition-all shadow-[0_0_15px_rgba(6,182,212,0.25)] hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] disabled:shadow-none border border-cyan-500">
                    Continue →
                </button>
            </div>
        </div>
    );
}

// ---- Step 3 ----
const ASIC_PRESETS: Record<string, { hash: number; watts: number; value: number }> = {
    'Antminer S21 Pro': { hash: 234, watts: 3510, value: 6200 },
    'Antminer S21': { hash: 200, watts: 3550, value: 5100 },
    'Antminer S19 XP': { hash: 140, watts: 3010, value: 4100 },
    'Antminer S19 Pro': { hash: 110, watts: 3250, value: 2800 },
    'Antminer S19j Pro': { hash: 100, watts: 3050, value: 2400 },
    'Whatsminer M60S': { hash: 186, watts: 3441, value: 5400 },
    'Whatsminer M56S': { hash: 212, watts: 6456, value: 5800 },
    'Whatsminer M50S': { hash: 126, watts: 3276, value: 3200 },
    'Avalon A1566': { hash: 185, watts: 3430, value: 4900 },
    'Jasminer X16-P': { hash: 5000, watts: 1400, value: 3100 },
};

function StepEquipment({ onFinish, onBack, saving }: {
    onFinish: (eq: EquipmentRow[], ins: { policyNumber: string; broker: string; propertyLimit: string; biLimit: string; renewal: string }) => void;
    onBack: () => void; saving: boolean;
}) {
    const [rows, setRows] = useState<EquipmentRow[]>([
        { id: '1', model: '', quantity: 1, hash_rate_ths_per_unit: 0, unit_value_usd: 0, purchase_date: '' },
    ]);
    const [policyNumber, setPolicyNumber] = useState('');
    const [broker, setBroker] = useState('');
    const [propertyLimit, setPropertyLimit] = useState('');
    const [biLimit, setBiLimit] = useState('');
    const [renewal, setRenewal] = useState('');

    const loadDemo = () => {
        setRows(DEMO_EQUIPMENT);
        setPolicyNumber(DEMO_INSURANCE.policyNumber);
        setBroker(DEMO_INSURANCE.broker);
        setPropertyLimit(DEMO_INSURANCE.propertyLimit);
        setBiLimit(DEMO_INSURANCE.biLimit);
        setRenewal(DEMO_INSURANCE.renewal);
    };

    const applyPreset = (id: string, model: string) => {
        const p = ASIC_PRESETS[model];
        setRows((prev) => prev.map((r) => r.id === id ? { ...r, model, ...(p ? { hash_rate_ths_per_unit: p.hash, unit_value_usd: p.value } : {}) } : r));
    };

    const updateRow = (id: string, field: keyof EquipmentRow, value: string | number) =>
        setRows((prev) => prev.map((r) => r.id === id ? { ...r, [field]: value } : r));

    const addRow = () => setRows((prev) => [...prev, { id: Date.now().toString(), model: '', quantity: 1, hash_rate_ths_per_unit: 0, unit_value_usd: 0, purchase_date: '' }]);
    const removeRow = (id: string) => setRows((prev) => prev.filter((r) => r.id !== id));

    const totalHash = rows.reduce((s, r) => s + r.quantity * r.hash_rate_ths_per_unit, 0);
    const totalValue = rows.reduce((s, r) => s + r.quantity * r.unit_value_usd, 0);
    const totalAsics = rows.reduce((s, r) => s + r.quantity, 0);
    const validEquipment = rows.some((r) => r.model.trim() !== '');

    return (
        <div>
            <ProgressBar step={3} total={3} />
            <div className="flex items-center justify-between mb-2">
                <div className="text-[10px] uppercase tracking-widest font-semibold text-slate-500">Step 3 of 3</div>
                <button onClick={loadDemo} className="text-xs text-cyan-500/70 hover:text-cyan-400 transition-colors underline-offset-4 hover:underline">
                    Fill demo data
                </button>
            </div>
            <h2 className="text-xl font-medium text-white tracking-wide mb-2">Equipment & insurance</h2>
            <p className="text-sm text-slate-400 mb-8 leading-relaxed">Your ASIC inventory becomes your Statement of Values — the most critical insurance document. Select a model and quantities auto-fill from specs.</p>

            <div className="border border-slate-700/50 rounded-xl overflow-hidden mb-6 shadow-lg bg-slate-900/50 backdrop-blur-sm">
                <div className="grid grid-cols-12 bg-slate-800/80 px-4 py-3 border-b border-slate-700/50 text-[10px] text-slate-400 uppercase tracking-widest font-semibold">
                    <div className="col-span-4">Model</div>
                    <div className="col-span-2 text-center">Qty</div>
                    <div className="col-span-2 text-center">TH/s</div>
                    <div className="col-span-3 text-center">Unit value</div>
                    <div className="col-span-1" />
                </div>
                {rows.map((row) => (
                    <div key={row.id} className="grid grid-cols-12 gap-2 px-4 py-3 border-b border-slate-700/50 last:border-0 items-center hover:bg-slate-800/30 transition-colors">
                        <div className="col-span-4">
                            <select value={row.model} onChange={(e) => applyPreset(row.id, e.target.value)}
                                className="w-full text-sm border border-slate-700 rounded-lg px-3 py-2 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all bg-slate-950 text-slate-200">
                                <option value="">Select ASIC...</option>
                                {Object.keys(ASIC_PRESETS).map((m) => <option key={m} value={m}>{m}</option>)}
                            </select>
                        </div>
                        <div className="col-span-2">
                            <input type="number" min={1} value={row.quantity || ''}
                                onChange={(e) => updateRow(row.id, 'quantity', parseInt(e.target.value) || 0)}
                                className="w-full text-sm border border-slate-700 rounded-lg px-3 py-2 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all text-center bg-slate-950 text-slate-200" />
                        </div>
                        <div className="col-span-2">
                            <input type="number" value={row.hash_rate_ths_per_unit || ''}
                                onChange={(e) => updateRow(row.id, 'hash_rate_ths_per_unit', parseFloat(e.target.value) || 0)}
                                className="w-full text-sm border border-slate-700 rounded-lg px-3 py-2 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all text-center bg-slate-950 text-slate-200" />
                        </div>
                        <div className="col-span-3">
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">$</span>
                                <input type="number" value={row.unit_value_usd || ''}
                                    onChange={(e) => updateRow(row.id, 'unit_value_usd', parseFloat(e.target.value) || 0)}
                                    className="w-full text-sm border border-slate-700 rounded-lg pl-7 pr-3 py-2 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all text-center bg-slate-950 text-slate-200" />
                            </div>
                        </div>
                        <div className="col-span-1 flex justify-center">
                            {rows.length > 1 && (
                                <button onClick={() => removeRow(row.id)} className="text-slate-500 hover:text-red-400 text-2xl leading-none transition-colors mb-1">×</button>
                            )}
                        </div>
                    </div>
                ))}
                <button onClick={addRow} className="w-full py-3.5 text-sm font-medium text-cyan-500 hover:text-cyan-400 hover:bg-slate-800/50 transition-colors border-t border-slate-700/50">
                    + Add ASIC model
                </button>
            </div>

            {validEquipment && (
                <div className="grid grid-cols-3 gap-4 mb-8">
                    {[
                        { label: 'Total hash rate', value: `${totalHash.toFixed(1)} TH/s` },
                        { label: 'Total ASICs', value: totalAsics.toLocaleString() },
                        { label: 'Equipment value', value: `$${totalValue.toLocaleString()}` },
                    ].map((s) => (
                        <div key={s.label} className="bg-slate-800/50 border border-slate-700/50 rounded-xl px-5 py-4 shadow-inner">
                            <div className="text-[10px] text-slate-400 mb-1.5 uppercase tracking-widest font-semibold">{s.label}</div>
                            <div className="text-xl font-medium text-white">{s.value}</div>
                        </div>
                    ))}
                </div>
            )}

            <div className="border-t border-slate-800/80 pt-6 mb-8">
                <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold mb-4 flex items-center gap-2">
                    Insurance details <span className="normal-case text-slate-600 font-normal">(/optional/)</span>
                </div>
                <div className="grid grid-cols-2 gap-4 mb-4">
                    <div><Label>Policy number</Label><Input value={policyNumber} onChange={setPolicyNumber} placeholder="CRC-2024-BTC-00847" /></div>
                    <div><Label>Broker</Label><Input value={broker} onChange={setBroker} placeholder="Alera Group" /></div>
                </div>
                <div className="grid grid-cols-3 gap-4">
                    <div><Label>Property limit ($)</Label><Input value={propertyLimit} onChange={setPropertyLimit} placeholder="12000000" type="number" /></div>
                    <div><Label>BI limit ($)</Label><Input value={biLimit} onChange={setBiLimit} placeholder="8500000" type="number" /></div>
                    <div><Label>Renewal date</Label><Input value={renewal} onChange={setRenewal} type="date" /></div>
                </div>
            </div>

            <div className="flex gap-4">
                <button onClick={onBack} className="px-6 py-3.5 border border-slate-700 rounded-xl text-sm text-slate-400 hover:bg-slate-800 hover:text-slate-300 hover:border-slate-600 transition-colors">← Back</button>
                <button onClick={() => validEquipment && onFinish(rows, { policyNumber, broker, propertyLimit, biLimit, renewal })}
                    disabled={!validEquipment || saving}
                    className="flex-1 py-3.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:border-slate-700 text-white rounded-xl text-sm font-medium transition-all shadow-[0_0_15px_rgba(6,182,212,0.25)] hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] disabled:shadow-none border border-cyan-500">
                    {saving ? 'Saving...' : 'Save & open dashboard →'}
                </button>
            </div>
        </div>
    );
}

// ---- Main ----
export default function SetupFlow({ onComplete }: { onComplete: (profile: OperatorProfile, facility: FacilitySetup) => void }) {
    const [step, setStep] = useState(1);
    const [saving, setSaving] = useState(false);
    const [opData, setOpData] = useState<{ name: string; role: string; company: string; phone: string } | null>(null);
    const [facData, setFacData] = useState<FacilityData | null>(null);

    const handleFinish = async (equipment: EquipmentRow[], insurance: { policyNumber: string; broker: string; propertyLimit: string; biLimit: string; renewal: string }) => {
        if (!opData || !facData) return;
        setSaving(true);
        try {
            const sessionToken = generateToken();
            const { data: profileRow, error: pErr } = await supabase.from('operator_profiles').insert({ ...opData, session_token: sessionToken }).select().single();
            if (pErr) throw pErr;

            const totalHash = equipment.reduce((s, r) => s + r.quantity * r.hash_rate_ths_per_unit, 0);
            const totalAsics = equipment.reduce((s, r) => s + r.quantity, 0);

            const { data: facilityRow, error: fErr } = await supabase.from('facilities').insert({
                operator_id: profileRow.id,
                facility_id: facData.facilityId,
                name: facData.name,
                address: facData.address,
                lat: facData.lat || null,
                lon: facData.lon || null,
                timezone: facData.timezone,
                policy_number: insurance.policyNumber || null,
                broker_name: insurance.broker || null,
                property_limit_usd: parseFloat(insurance.propertyLimit) || null,
                bi_limit_usd: parseFloat(insurance.biLimit) || null,
                policy_renewal_date: insurance.renewal || null,
                hash_rate_baseline_ths: totalHash,
                asic_count_total: totalAsics,
                status: 'operational',
                pool_api_key: facData.poolApiKey || null,
                pool_provider: facData.poolProvider || 'Foundry',
            }).select().single();
            if (fErr) throw fErr;

            const validEq = equipment.filter((r) => r.model);
            if (validEq.length > 0) {
                const { error: eErr } = await supabase.from('facility_equipment').insert(
                    validEq.map((r) => ({ facility_id: facilityRow.id, model: r.model, quantity: r.quantity, hash_rate_ths_per_unit: r.hash_rate_ths_per_unit, unit_value_usd: r.unit_value_usd, purchase_date: r.purchase_date || null }))
                );
                if (eErr) throw eErr;
            }

            await supabase.from('operator_profiles').update({ default_facility_id: facilityRow.id }).eq('id', profileRow.id);
            const profile: OperatorProfile = { ...profileRow, session_token: sessionToken };
            saveSession(profile, facilityRow as FacilitySetup);
            onComplete(profile, facilityRow as FacilitySetup);
        } catch (err) {
            console.error('Setup failed:', err);
            alert('Setup failed — check the browser console.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="min-h-screen bg-slate-950 text-slate-300 font-sans selection:bg-cyan-500/30 flex items-center justify-center p-4 relative overflow-hidden">
            {/* Background grid + glow */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-cyan-900/15 rounded-full blur-[100px] pointer-events-none" />

            <div className="relative z-10 w-full max-w-xl bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-2xl p-8 shadow-2xl">
                {step === 1 && <StepOperator onNext={(d) => { setOpData(d); setStep(2); }} />}
                {step === 2 && <StepFacility onNext={(d) => { setFacData(d); setStep(3); }} onBack={() => setStep(1)} />}
                {step === 3 && <StepEquipment onFinish={handleFinish} onBack={() => setStep(2)} saving={saving} />}
            </div>
        </div>
    );
}