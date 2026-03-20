import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchPoolHashRateHistory, calculateBI } from './data';

// Mock the global fetch
global.fetch = vi.fn();

describe('data.ts', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('fetchPoolHashRateHistory', () => {
    it('should fetch data from Braiins pool successfully', async () => {
      const mockResponse = {
        btc: {
          hash_rate_5m: 150.5,
        }
      };

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      const result = await fetchPoolHashRateHistory('test-api-key');
      
      expect(global.fetch).toHaveBeenCalledWith(
        'https://pool.braiins.com/accounts/profile/json/btc/',
        expect.objectContaining({
          headers: {
            'SlushPool-Auth-Token': 'test-api-key',
          },
        })
      );
      
      expect(result).toEqual({
        source: 'Braiins Pool',
        baseline_ths: 150.5,
        history_90d: 'captured',
      });
    });

    it('should fallback to ViaBTC if Braiins fails', async () => {
      const mockViaBTCResponse = {
        data: [{
          hashrate: 145,
        }],
      };

      (global.fetch as any)
        .mockResolvedValueOnce({
          ok: false,
          status: 401,
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockViaBTCResponse,
        });

      const result = await fetchPoolHashRateHistory('test-api-key');
      
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(result).toEqual({
        source: 'ViaBTC',
        baseline_ths: 145,
        history_90d: 'captured',
      });
    });

    it('should fallback to mock data if all APIs fail', async () => {
      (global.fetch as any).mockRejectedValue(new Error('Network error'));

      const result = await fetchPoolHashRateHistory('test-api-key');
      
      expect(result).toEqual({
        source: 'Mocked Pool (API Failed/CORS)',
        baseline_ths: 150.2,
        history_90d: 'captured',
      });
    });
  });

  describe('calculateBI', () => {
    it('should calculate BI loss for fire incident', () => {
      const result = calculateBI(100, 50000, 'fire', 600);
      
      expect(result).toHaveProperty('bi_loss_per_hour_usd');
      expect(result).toHaveProperty('estimated_recovery_days_min');
      expect(result).toHaveProperty('estimated_recovery_days_max');
      
      expect(result.estimated_recovery_days_min).toBe(90);
      expect(result.estimated_recovery_days_max).toBe(180);
    });
  });
});
