// ============================================================
// External data fetchers for auto-collected claim documents
// All called at incident declaration time (T+0)
// ============================================================

// ============================================================
// BTC Price — CoinGecko (free, no API key needed)
// ============================================================
export async function fetchBtcPrice(): Promise<number> {
  const res = await fetch(
    'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd'
  );
  const data = await res.json();
  return data.bitcoin.usd as number;
}

// ============================================================
// Weather — Open-Meteo (free, no API key)
// ============================================================
export interface WeatherSnapshot {
  temperature_c: number;
  weather_code: number;
  wind_speed_kmh: number;
  precipitation_mm: number;
  description: string;
  captured_at: string;
}

export async function fetchWeather(
  lat: number,
  lon: number
): Promise<WeatherSnapshot> {
  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?` +
      `latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,weather_code,wind_speed_10m,precipitation` +
      `&timezone=auto`
  );
  const data = await res.json();
  const current = data.current;

  return {
    temperature_c: current.temperature_2m,
    weather_code: current.weather_code,
    wind_speed_kmh: current.wind_speed_10m,
    precipitation_mm: current.precipitation,
    description: weatherCodeToDescription(current.weather_code),
    captured_at: new Date().toISOString(),
  };
}

function weatherCodeToDescription(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 49) return 'Fog';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain showers';
  if (code <= 99) return 'Thunderstorm';
  return 'Unknown';
}

// ============================================================
// Bittensor — query metagraph for miner state
// Used to get cryptographic proof of pre-incident operations
// ============================================================
export interface BittensorState {
  captured_at: string;
  hotkey?: string;
  subnet_uid?: number;
  stake?: number;
  rank?: number;
  trust?: number;
  consensus?: number;
  incentive?: number;
  emission?: number;
  active?: boolean;
  note: string;
}

export async function fetchBittensorState(hotkey: string, netuid = 1): Promise<BittensorState> {
  // Bittensor doesn't have a public REST API for metagraph yet.
  // In production, you'd run: btcli wallet overview --hotkey <hotkey>
  // or query the subtensor endpoint directly via the Python SDK.
  // For the hackathon, we hit the taostats.io API as a proxy.
  try {
    const res = await fetch(`https://taostats.io/api/v1/validator?hotkey=${hotkey}&netuid=${netuid}`);
    if (!res.ok) throw new Error('taostats API unavailable');
    const data = await res.json();
    return {
      captured_at: new Date().toISOString(),
      hotkey,
      subnet_uid: netuid,
      stake: data.stake,
      rank: data.rank,
      incentive: data.incentive,
      emission: data.emission,
      active: data.active,
      note: 'Captured from taostats.io at incident declaration time',
    };
  } catch {
    // Fallback: return a placeholder that documents the attempt
    return {
      captured_at: new Date().toISOString(),
      hotkey,
      subnet_uid: netuid,
      note: 'Bittensor state capture attempted at incident declaration time. Manual verification required.',
    };
  }
}

// ============================================================
// BI Loss Calculator
// Formula: (hash_rate_ths / network_hash_rate_ths) * block_reward_btc * blocks_per_hour * btc_price
// Simplified to: uses solo-equivalent or pool share estimate
// ============================================================
export interface BiCalculation {
  hash_rate_baseline_ths: number;
  btc_price_usd: number;
  bi_loss_per_hour_usd: number;
  bi_loss_per_day_usd: number;
  estimated_total_claim_usd: number;
  recovery_days_min: number;
  recovery_days_max: number;
  methodology: string;
  calculated_at: string;
}

// Network-level assumptions (update these or fetch from API for production)
const BLOCK_REWARD_BTC = 3.125; // post-April 2024 halving
const BLOCKS_PER_HOUR = 6; // 1 block per 10 min average
const NETWORK_HASH_RATE_EH = 600; // ~600 EH/s as of mid-2024, update this

// Equipment lead times by incident type
const RECOVERY_DAYS: Record<string, [number, number]> = {
  fire: [90, 180],
  water: [60, 120],
  power: [7, 30],
  cooling: [3, 14],
  equipment: [150, 210], // ASIC replacement
  unknown: [30, 180],
};

export function calculateBiLoss(
  hashRateBaselineThs: number,
  btcPriceUsd: number,
  incidentType: string
): BiCalculation {
  const networkHashRateThs = NETWORK_HASH_RATE_EH * 1_000_000; // convert EH to TH
  const minerShare = hashRateBaselineThs / networkHashRateThs;
  const btcPerHour = minerShare * BLOCK_REWARD_BTC * BLOCKS_PER_HOUR;
  const lossPerHour = btcPerHour * btcPriceUsd;
  const lossPerDay = lossPerHour * 24;

  const [min, max] = RECOVERY_DAYS[incidentType] ?? RECOVERY_DAYS.unknown;
  const avgRecoveryDays = (min + max) / 2;
  const estimatedTotal = lossPerDay * avgRecoveryDays;

  return {
    hash_rate_baseline_ths: hashRateBaselineThs,
    btc_price_usd: btcPriceUsd,
    bi_loss_per_hour_usd: Math.round(lossPerHour * 100) / 100,
    bi_loss_per_day_usd: Math.round(lossPerDay * 100) / 100,
    estimated_total_claim_usd: Math.round(estimatedTotal),
    recovery_days_min: min,
    recovery_days_max: max,
    methodology: `Pool-equivalent share: ${hashRateBaselineThs} TH/s ÷ ${(NETWORK_HASH_RATE_EH * 1000).toFixed(0)} PH/s × ${BLOCK_REWARD_BTC} BTC/block × ${BLOCKS_PER_HOUR} blocks/hr × $${btcPriceUsd.toLocaleString()}/BTC`,
    calculated_at: new Date().toISOString(),
  };
}

// ============================================================
// Incident declaration — calls all fetchers concurrently
// ============================================================
export interface DeclarationData {
  btcPriceUsd: number;
  weather: WeatherSnapshot | null;
  bittensorState: BittensorState | null;
  biCalculation: BiCalculation | null;
}

export async function captureDeclarationData(
  lat: number,
  lon: number,
  hashRateBaseline: number,
  bittensorHotkey?: string
): Promise<DeclarationData> {
  const [btcPrice, weather, bittensorState] = await Promise.allSettled([
    fetchBtcPrice(),
    fetchWeather(lat, lon),
    bittensorHotkey ? fetchBittensorState(bittensorHotkey) : Promise.resolve(null),
  ]);

  const price = btcPrice.status === 'fulfilled' ? btcPrice.value : 67000;
  const biCalc = calculateBiLoss(hashRateBaseline, price, 'unknown');

  return {
    btcPriceUsd: price,
    weather: weather.status === 'fulfilled' ? weather.value : null,
    bittensorState:
      bittensorState.status === 'fulfilled' ? (bittensorState.value as BittensorState) : null,
    biCalculation: biCalc,
  };
}
