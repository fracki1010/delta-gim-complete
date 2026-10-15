export interface HealthResponse {
  status: 'ok' | 'degraded';
  database: string;
  uptime: number;
  timestamp: string;
}
