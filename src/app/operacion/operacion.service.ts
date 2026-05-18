import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable, of } from 'rxjs';
import { environment } from '../../environments/environment';
import { DeviceAuthService } from '../seguridad/device-auth.service';
import { SeguridadService } from '../seguridad/seguridad.service';
import {
  AbrirSesionModuloRequest,
  AuditoriaDTO,
  AuditoriaQuery,
  AverageTimesDTO,
  CancelarTicketRequest,
  CompletarTicketRequest,
  DashboardQuery,
  DashboardSlaQuery,
  EmitirTicketRecepcionRequest,
  EmitirTicketTotemRequest,
  ForzarCierreSesionRequest,
  IniciarAtencionTicketRequest,
  LineaTiempoOperacionalDTO,
  LineaTiempoOperacionalQuery,
  LlamarSiguienteRequest,
  NoShowTicketRequest,
  OperationalMonitoringQuery,
  OperationalMonitoringSummaryDTO,
  OutcomeBreakdownDTO,
  PantallaPublicaUltimosLlamadosQuery,
  PausarFilaRequest,
  PausarSesionModuloRequest,
  QueueAverageWaitDTO,
  QueueBacklogDTO,
  QueueControlItemDTO,
  QueueSlaDTO,
  ReanudarFilaRequest,
  RegisterOperationalEventRequest,
  RellamarTicketRequest,
  QueueServiceSelectOptionDTO,
  SelectOptionDTO,
  ServicioDisponibleTotemDTO,
  SesionActivaDTO,
  SesionesActivasQuery,
  SesionModuloDTO,
  StaffProductivityDTO,
  StaffProductivityQuery,
  TicketEmitidoDTO,
  TicketEsperaDTO,
  TicketEstadoWorkflowDTO,
  TicketReportQuery,
  TicketReportSummaryDTO,
  TicketTimelineDTO,
  TicketLlamadoDTO,
  TicketMetricaDTO,
  TicketMetricasQuery,
  TicketOutcomesDTO,
  TicketsIssuedByDayDTO,
  TicketsIssuedByHourDTO,
  TotemServiciosDisponiblesQuery,
  TicketsEsperaQuery,
  TransferenciaTicketResultadoDTO,
  TransferirTicketRequest,
  UltimoLlamadoPantallaDTO
} from './operacion';
import { PagedResult } from '../compartidos/modelos/paged-result';

@Injectable({ providedIn: 'root' })
export class OperacionService {
  private http = inject(HttpClient);
  private deviceAuthService = inject(DeviceAuthService);
  private seguridadService = inject(SeguridadService);
  private urlBase = environment.apiURL;

  obtenerSucursales(): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/branches`).pipe(
      map(opciones => this.seguridadService.filtrarOpcionesSede(opciones))
    );
  }

  obtenerModulos(branchId: number | null): Observable<SelectOptionDTO[]> {
    if (!this.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/counters`, {
      params: this.construirParams({ branchId })
    });
  }

  obtenerFilas(branchId: number | null): Observable<SelectOptionDTO[]> {
    if (!this.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/service-queues`, {
      params: this.construirParams({ branchId })
    }).pipe(
      map(opciones => this.seguridadService.filtrarOpcionesFila(opciones, branchId))
    );
  }

  obtenerFuncionarios(branchId: number | null): Observable<SelectOptionDTO[]> {
    if (!this.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/staff`, {
      params: this.construirParams({ branchId })
    });
  }

  obtenerTotems(branchId: number | null): Observable<SelectOptionDTO[]> {
    if (!this.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/totem-devices`, {
      params: this.construirParams({ branchId })
    });
  }

  obtenerPantallasPublicas(branchId: number | null): Observable<SelectOptionDTO[]> {
    if (!this.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/public-display-devices`, {
      params: this.construirParams({ branchId })
    });
  }

  obtenerServicios(serviceCategoryId: number | null = null): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/services`, {
      params: this.construirParams({ serviceCategoryId })
    });
  }

  obtenerMotivosPausa(scope: 'QUEUE' | 'COUNTER_SESSION'): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/pause-reasons`, {
      params: this.construirParams({ scope })
    });
  }

  obtenerPrioridadesTicket(): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/ticket-priorities`);
  }

  obtenerEstadosTicket(): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/ticket-statuses`);
  }

  obtenerOrigenesTicket(): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/ticket-sources`);
  }

  abrirSesion(request: AbrirSesionModuloRequest): Observable<SesionModuloDTO> {
    return this.http.post<SesionModuloDTO>(`${this.urlBase}/counter-sessions`, request);
  }

  obtenerSesionActual(): Observable<SesionModuloDTO | null> {
    return this.http.get<SesionModuloDTO | null>(`${this.urlBase}/counter-sessions/current`);
  }

  cerrarSesion(counterSessionId: number): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/counter-sessions/${counterSessionId}/close`, null);
  }

  llamarSiguiente(counterSessionId: number, request: LlamarSiguienteRequest): Observable<TicketLlamadoDTO> {
    return this.http.post<TicketLlamadoDTO>(
      `${this.urlBase}/counter-sessions/${counterSessionId}/call-next`,
      request
    );
  }

  rellamarTicket(counterSessionId: number, request: RellamarTicketRequest): Observable<TicketLlamadoDTO> {
    return this.http.post<TicketLlamadoDTO>(
      `${this.urlBase}/counter-sessions/${counterSessionId}/recall`,
      request
    );
  }

  pausarSesion(counterSessionId: number, request: PausarSesionModuloRequest): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/counter-sessions/${counterSessionId}/pause`, request);
  }

  reanudarSesion(counterSessionId: number): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/counter-sessions/${counterSessionId}/resume`, null);
  }

  obtenerSesionesActivas(query: SesionesActivasQuery): Observable<SesionActivaDTO[]> {
    return this.http.get<SesionActivaDTO[]>(`${this.urlBase}/counter-sessions/active`, {
      params: this.construirParams({ ...query })
    });
  }

  forzarCierreSesion(counterSessionId: number, request: ForzarCierreSesionRequest): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/counter-sessions/${counterSessionId}/force-close`, request);
  }

  pausarFila(queueId: number, request: PausarFilaRequest): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/queues/${queueId}/pause`, request);
  }

  reanudarFila(queueId: number, request: ReanudarFilaRequest): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/queues/${queueId}/resume`, request);
  }

  obtenerControlFilas(branchId: number | null): Observable<QueueControlItemDTO[]> {
    if (!this.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<QueueControlItemDTO[]>(`${this.urlBase}/queues/control`, {
      params: this.construirParams({ branchId })
    });
  }

  obtenerTicketsEspera(query: TicketsEsperaQuery): Observable<PagedResult<TicketEsperaDTO>> {
    return this.http.get<PagedResult<TicketEsperaDTO>>(`${this.urlBase}/tickets/waiting`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerMetricasTickets(query: TicketMetricasQuery): Observable<PagedResult<TicketMetricaDTO>> {
    return this.http.get<PagedResult<TicketMetricaDTO>>(`${this.urlBase}/tickets/metrics`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerTicket(ticketId: number): Observable<TicketEstadoWorkflowDTO> {
    return this.http.get<TicketEstadoWorkflowDTO>(`${this.urlBase}/tickets/${ticketId}`);
  }

  obtenerTicketPorCodigo(issuedCode: string, branchId: number | null): Observable<TicketEstadoWorkflowDTO> {
    return this.http.get<TicketEstadoWorkflowDTO>(
      `${this.urlBase}/tickets/by-code/${encodeURIComponent(issuedCode)}`,
      { params: this.construirParams({ branchId }) }
    );
  }

  obtenerTimelineTicket(ticketId: number): Observable<TicketTimelineDTO> {
    return this.http.get<TicketTimelineDTO>(`${this.urlBase}/tickets/${ticketId}/timeline`);
  }

  obtenerDestinosDerivacion(
    branchId: number | null,
    queueId: number | null = null
  ): Observable<QueueServiceSelectOptionDTO[]> {
    if (!this.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<QueueServiceSelectOptionDTO[]>(`${this.urlBase}/selects/queue-services`, {
      params: this.construirParams({ branchId, queueId })
    }).pipe(
      map(destinos => this.seguridadService.filtrarDestinosPorAcceso(destinos))
    );
  }

  iniciarAtencionTicket(
    ticketId: number,
    request: IniciarAtencionTicketRequest
  ): Observable<TicketEstadoWorkflowDTO> {
    return this.http.post<TicketEstadoWorkflowDTO>(`${this.urlBase}/tickets/${ticketId}/start-service`, request);
  }

  completarTicket(ticketId: number, request: CompletarTicketRequest): Observable<TicketEstadoWorkflowDTO> {
    return this.http.post<TicketEstadoWorkflowDTO>(`${this.urlBase}/tickets/${ticketId}/complete`, request);
  }

  marcarNoShow(ticketId: number, request: NoShowTicketRequest): Observable<TicketEstadoWorkflowDTO> {
    return this.http.post<TicketEstadoWorkflowDTO>(`${this.urlBase}/tickets/${ticketId}/no-show`, request);
  }

  cancelarTicket(ticketId: number, request: CancelarTicketRequest): Observable<TicketEstadoWorkflowDTO> {
    return this.http.post<TicketEstadoWorkflowDTO>(`${this.urlBase}/tickets/${ticketId}/cancel`, request);
  }

  transferirTicket(
    ticketId: number,
    request: TransferirTicketRequest
  ): Observable<TransferenciaTicketResultadoDTO> {
    return this.http.post<TransferenciaTicketResultadoDTO>(`${this.urlBase}/tickets/${ticketId}/transfer`, request);
  }

  obtenerServiciosDisponiblesTotem(
    query: TotemServiciosDisponiblesQuery
  ): Observable<PagedResult<ServicioDisponibleTotemDTO>> {
    return this.http.get<PagedResult<ServicioDisponibleTotemDTO>>(`${this.urlBase}/totems/available-services`, {
      headers: this.construirAuthorizationHeader(this.deviceAuthService.obtenerTokenTotem()),
      params: this.construirParams({ ...query })
    });
  }

  emitirTicketTotem(request: EmitirTicketTotemRequest): Observable<TicketEmitidoDTO> {
    return this.http.post<TicketEmitidoDTO>(`${this.urlBase}/totem/tickets`, request, {
      headers: this.construirAuthorizationHeader(this.deviceAuthService.obtenerTokenTotem())
    });
  }

  emitirTicketRecepcion(request: EmitirTicketRecepcionRequest): Observable<TicketEmitidoDTO> {
    return this.http.post<TicketEmitidoDTO>(`${this.urlBase}/tickets`, request);
  }

  obtenerUltimosLlamadosPantalla(
    query: PantallaPublicaUltimosLlamadosQuery
  ): Observable<PagedResult<UltimoLlamadoPantallaDTO>> {
    return this.http.get<PagedResult<UltimoLlamadoPantallaDTO>>(`${this.urlBase}/public-displays/last-calls`, {
      headers: this.construirAuthorizationHeader(this.deviceAuthService.obtenerTokenPantallaPublica()),
      params: this.construirParams({ ...query })
    });
  }

  obtenerAuditoria(query: AuditoriaQuery): Observable<PagedResult<AuditoriaDTO>> {
    return this.http.get<PagedResult<AuditoriaDTO>>(`${this.urlBase}/audit-logs`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerAuditoriaPorId(auditLogId: number): Observable<AuditoriaDTO> {
    return this.http.get<AuditoriaDTO>(`${this.urlBase}/audit-logs/${auditLogId}`);
  }

  obtenerLineaTiempoOperacional(
    query: LineaTiempoOperacionalQuery
  ): Observable<PagedResult<LineaTiempoOperacionalDTO>> {
    return this.http.get<PagedResult<LineaTiempoOperacionalDTO>>(
      `${this.urlBase}/audit-logs/operational-timeline`,
      {
        params: this.construirParams({ ...query })
      }
    );
  }

  obtenerDashboardTicketsEmitidosPorDia(query: DashboardQuery): Observable<TicketsIssuedByDayDTO[]> {
    return this.http.get<TicketsIssuedByDayDTO[]>(`${this.urlBase}/dashboard/tickets-issued-by-day`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerDashboardTicketsEmitidosPorHora(query: DashboardQuery): Observable<TicketsIssuedByHourDTO[]> {
    return this.http.get<TicketsIssuedByHourDTO[]>(`${this.urlBase}/dashboard/tickets-issued-by-hour`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerDashboardTiemposPromedio(query: DashboardQuery): Observable<AverageTimesDTO> {
    return this.http.get<AverageTimesDTO>(`${this.urlBase}/dashboard/average-times`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerDashboardResultados(query: DashboardQuery): Observable<TicketOutcomesDTO> {
    return this.http.get<TicketOutcomesDTO>(`${this.urlBase}/dashboard/outcomes`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerDashboardProductividad(query: StaffProductivityQuery): Observable<PagedResult<StaffProductivityDTO>> {
    return this.http.get<PagedResult<StaffProductivityDTO>>(`${this.urlBase}/dashboard/staff-productivity`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerDashboardSlaFilas(query: DashboardSlaQuery): Observable<QueueSlaDTO[]> {
    return this.http.get<QueueSlaDTO[]>(`${this.urlBase}/dashboard/queue-sla`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerDashboardBacklogFilas(query: DashboardQuery): Observable<QueueBacklogDTO[]> {
    return this.http.get<QueueBacklogDTO[]>(`${this.urlBase}/dashboard/queue-backlog`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerDashboardEsperaFilas(query: DashboardQuery): Observable<QueueAverageWaitDTO[]> {
    return this.http.get<QueueAverageWaitDTO[]>(`${this.urlBase}/dashboard/queue-average-wait`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerDashboardResultadosFilaServicio(query: DashboardQuery): Observable<OutcomeBreakdownDTO[]> {
    return this.http.get<OutcomeBreakdownDTO[]>(`${this.urlBase}/dashboard/outcome-breakdown`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerMonitoreoOperativo(query: OperationalMonitoringQuery): Observable<OperationalMonitoringSummaryDTO> {
    return this.http.get<OperationalMonitoringSummaryDTO>(`${this.urlBase}/operational-monitoring/summary`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerReporteTickets(query: TicketReportQuery): Observable<TicketReportSummaryDTO> {
    return this.http.get<TicketReportSummaryDTO>(`${this.urlBase}/reports/tickets/summary`, {
      params: this.construirParams({ ...query })
    });
  }

  exportarReporteTickets(query: TicketReportQuery, format: 'csv' | 'excel'): Observable<Blob> {
    return this.http.get(`${this.urlBase}/reports/tickets/export`, {
      params: this.construirParams({ ...query, format }),
      responseType: 'blob'
    });
  }

  registrarEventoOperacional(
    request: RegisterOperationalEventRequest,
    token: string | null = null
  ): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/operational-monitoring/events`, request, {
      headers: this.construirAuthorizationHeader(token)
    });
  }

  private construirParams(filtros: Record<string, unknown>): HttpParams {
    let params = new HttpParams();

    Object.entries(filtros).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') {
        return;
      }

      params = params.set(key, String(value));
    });

    return params;
  }

  private construirAuthorizationHeader(token: string | null): Record<string, string> | undefined {
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  }

  private sedePermitida(branchId: number | null): boolean {
    return !branchId || this.seguridadService.sedePermitida(branchId);
  }
}
