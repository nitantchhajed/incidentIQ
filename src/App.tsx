import { useState, useEffect } from 'react';
import LandingPage from './views/LandingPage';
import SetupFlow, {
  loadSession,
  saveSession,
  type OperatorProfile,
  type FacilitySetup,
} from './views/SetupFlow';
import OperatorView from './views/OperatorView';
import InsurerView from './views/InsurerView';
import CRCView from './views/CRCView';

const DEMO_PROFILE: OperatorProfile = {
  id: 'demo-profile-001',
  name: 'James Rodriguez',
  role: 'Site Manager',
  company: 'NV Mining Corp',
  phone: '+1 702 555 0198',
  session_token: 'demo-token',
  default_facility_id: 'demo-facility-001',
};

const DEMO_FACILITY: FacilitySetup = {
  id: 'demo-facility-001',
  facility_id: 'NV-SITE-3',
  name: 'Nevada Site 3',
  address: '4820 Industrial Pkwy, Henderson, NV 89002',
  lat: 36.0395,
  lon: -114.9817,
  timezone: 'America/Los_Angeles',
  policy_number: 'CRC-2024-BTC-00847',
  broker_name: 'Alera Group',
  property_limit_usd: 12000000,
  bi_limit_usd: 8500000,
  policy_renewal_date: '2026-01-15',
  hash_rate_baseline_ths: 140.5,
  asic_count_total: 847,
  status: 'operational',
};

export default function App() {
  const path = window.location.pathname;
  if (path === '/insurer') return <InsurerView />;
  if (path === '/crc') return <CRCView />;
  return <OperatorApp />;
}

type AppState = 'loading' | 'landing' | 'setup' | 'ready';

function OperatorApp() {
  const [appState, setAppState] = useState<AppState>('loading');
  const [profile, setProfile] = useState<OperatorProfile | null>(null);
  const [facility, setFacility] = useState<FacilitySetup | null>(null);

  // Push a history entry whenever app state changes
  // so the browser back button works correctly
  const navigateTo = (state: AppState) => {
    window.history.pushState({ appState: state }, '', '/');
    setAppState(state);
  };

  // On mount: restore session OR check if there's a history state to restore
  useEffect(() => {
    const session = loadSession();
    if (session?.profile && session?.facility) {
      setProfile(session.profile);
      setFacility(session.facility);
      // Don't push history here — just restore silently
      setAppState('ready');
      window.history.replaceState({ appState: 'ready' }, '', '/');
    } else {
      setAppState('landing');
      window.history.replaceState({ appState: 'landing' }, '', '/');
    }
  }, []);

  // Listen for browser back/forward button
  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      const state = e.state?.appState as AppState | undefined;

      if (!state || state === 'landing') {
        // Clear session so they go back to landing cleanly
        setProfile(null);
        setFacility(null);
        setAppState('landing');
      } else if (state === 'setup') {
        setAppState('setup');
      } else if (state === 'ready') {
        // If we have a session, restore it
        const session = loadSession();
        if (session?.profile && session?.facility) {
          setProfile(session.profile);
          setFacility(session.facility);
          setAppState('ready');
        } else {
          setAppState('landing');
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleDemo = () => {
    saveSession(DEMO_PROFILE, DEMO_FACILITY);
    setProfile(DEMO_PROFILE);
    setFacility(DEMO_FACILITY);
    navigateTo('ready');
  };

  const handleSetupComplete = (p: OperatorProfile, f: FacilitySetup) => {
    setProfile(p);
    setFacility(f);
    navigateTo('ready');
  };

  if (appState === 'loading') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-slate-700 border-t-cyan-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (appState === 'landing') {
    return (
      <LandingPage
        onDemo={handleDemo}
        onSetup={() => navigateTo('setup')}
      />
    );
  }

  if (appState === 'setup' || !facility || !profile) {
    return <SetupFlow onComplete={handleSetupComplete} />;
  }

  return <OperatorView profile={profile} facility={facility} />;
}