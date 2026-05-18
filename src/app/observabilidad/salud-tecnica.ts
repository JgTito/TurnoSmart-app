export type EstadoHealthCheck = 'Healthy' | 'Degraded' | 'Unhealthy' | 'Unknown';

export interface HealthCheckItemDTO {
  name: string;
  status: EstadoHealthCheck | string;
  description: string | null;
  durationMs: number;
  error: string | null;
}

export interface HealthCheckResponseDTO {
  status: EstadoHealthCheck | string;
  totalDurationMs: number;
  checks: HealthCheckItemDTO[];
}

export interface SaludTecnicaSnapshot {
  general: HealthCheckResponseDTO | null;
  live: HealthCheckResponseDTO | null;
  ready: HealthCheckResponseDTO | null;
  cargando: boolean;
  consultadoAt: string | null;
  error: string | null;
}
