import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { forkJoin, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { HealthCheckResponseDTO, SaludTecnicaSnapshot } from './salud-tecnica';

@Injectable({ providedIn: 'root' })
export class SaludTecnicaService {
  private http = inject(HttpClient);
  private readonly healthBaseUrl = this.obtenerHealthBaseUrl();
  private pollingTimer: ReturnType<typeof setInterval> | null = null;

  readonly snapshot = signal<SaludTecnicaSnapshot>({
    general: null,
    live: null,
    ready: null,
    cargando: false,
    consultadoAt: null,
    error: null
  });

  readonly estadoGeneral = computed(() => this.snapshot().general?.status ?? 'Unknown');
  readonly estadoApi = computed(() => this.snapshot().live?.status ?? this.snapshot().general?.status ?? 'Unknown');
  readonly estadoBaseDatos = computed(() =>
    this.snapshot().ready?.checks.find(check => check.name === 'sql-server')?.status ??
    this.snapshot().general?.checks.find(check => check.name === 'sql-server')?.status ??
    'Unknown');
  readonly disponible = computed(() => this.estadoApi() === 'Healthy' && this.estadoBaseDatos() === 'Healthy');

  iniciarMonitoreo(intervalMs = 60000): void {
    if (!this.snapshot().consultadoAt && !this.snapshot().cargando) {
      this.refrescar();
    }

    if (this.pollingTimer) {
      return;
    }

    this.pollingTimer = setInterval(() => this.refrescar(true), intervalMs);
  }

  detenerMonitoreo(): void {
    if (!this.pollingTimer) {
      return;
    }

    clearInterval(this.pollingTimer);
    this.pollingTimer = null;
  }

  refrescar(silencioso = false): void {
    if (!silencioso) {
      this.snapshot.update(actual => ({ ...actual, cargando: true, error: null }));
    }

    forkJoin({
      general: this.consultar('/health'),
      live: this.consultar('/health/live'),
      ready: this.consultar('/health/ready')
    }).pipe(
      finalize(() => {
        if (!silencioso) {
          this.snapshot.update(actual => ({ ...actual, cargando: false }));
        }
      })
    ).subscribe({
      next: resultado => {
        const errores = [resultado.general.error, resultado.live.error, resultado.ready.error]
          .filter((error): error is string => Boolean(error));

        this.snapshot.set({
          general: resultado.general.data,
          live: resultado.live.data,
          ready: resultado.ready.data,
          cargando: false,
          consultadoAt: new Date().toISOString(),
          error: errores[0] ?? null
        });
      },
      error: error => {
        this.snapshot.update(actual => ({
          ...actual,
          cargando: false,
          consultadoAt: new Date().toISOString(),
          error: this.normalizarError(error)
        }));
      }
    });
  }

  private consultar(path: string) {
    return this.http.get<HealthCheckResponseDTO>(`${this.healthBaseUrl}${path}`).pipe(
      map(data => ({ data, error: null as string | null })),
      catchError((error: HttpErrorResponse) => of({
        data: this.extraerPayloadError(error),
        error: this.normalizarError(error)
      }))
    );
  }

  private extraerPayloadError(error: HttpErrorResponse): HealthCheckResponseDTO | null {
    const payload = error.error as Partial<HealthCheckResponseDTO> | null;
    if (payload && typeof payload === 'object' && typeof payload.status === 'string') {
      return {
        status: payload.status,
        totalDurationMs: Number(payload.totalDurationMs ?? 0),
        checks: Array.isArray(payload.checks) ? payload.checks : []
      };
    }

    return null;
  }

  private normalizarError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No se pudo conectar con el endpoint de salud.';
      }

      return `Health respondio HTTP ${error.status}.`;
    }

    return error instanceof Error ? error.message : 'No se pudo consultar la salud tecnica.';
  }

  private obtenerHealthBaseUrl(): string {
    try {
      const url = new URL(environment.apiURL);
      return url.origin;
    } catch {
      return environment.apiURL.replace(/\/api\/?$/i, '');
    }
  }
}
