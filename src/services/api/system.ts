import { apiClient } from './client';

export interface SystemMemoryResponse {
  timestamp: string;
  memory: SystemMemoryStats;
  swap: SystemSwapStats;
}

export interface SystemStatusResponse extends SystemMemoryResponse {
  cpu: {
    cores: number;
    used_percent: number;
    load1: number;
    load5: number;
    load15: number;
  };
  network: {
    rx_bytes: number;
    tx_bytes: number;
    rx_bytes_per_second: number;
    tx_bytes_per_second: number;
  };
  websocket: {
    downstream: number;
    upstream: number;
    total: number;
  };
  disk?: SystemDiskStats;
}

export interface SystemMemoryStats {
  total_bytes: number;
  available_bytes: number;
  used_bytes: number;
  free_bytes: number;
  buffers_bytes: number;
  cached_bytes: number;
  used_percent: number;
}

export interface SystemSwapStats {
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  used_percent: number;
}

export interface SystemDiskStats {
  mount_path?: string;
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  available_bytes?: number;
  used_percent: number;
}

export const systemApi = {
  getMemory: () => apiClient.get<SystemMemoryResponse>('/system/memory'),
  getStatus: () => apiClient.get<SystemStatusResponse>('/system/status'),
};
