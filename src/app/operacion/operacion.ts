export interface SelectOptionDTO {
  value: number | string | boolean;
  label: string;
}

export interface ServiceQueueSelectOptionDTO extends SelectOptionDTO {
  value: number;
  branchId: number;
  code: string;
  ticketPrefix: string;
  allowPriority: boolean;
  isActive: boolean;
}

export interface QueueControlItemDTO {
  branchId: number;
  branchName: string;
  queueId: number;
  queueCode: string;
  queueName: string;
  ticketPrefix: string;
  allowPriority: boolean;
  isActive: boolean;
  isPaused: boolean;
  queuePauseId: number | null;
  pauseReasonName: string | null;
  pausedAt: string | null;
  pausedMinutes: number | null;
  pausedByStaffId: number | null;
  pausedByStaffName: string | null;
  notes: string | null;
}

export const LLAVE_SESION_MODULO = 'turnosmart-counter-session';
export const LLAVE_ULTIMO_TICKET_MODULO = 'turnosmart-counter-session-last-ticket';

export function limpiarSesionModuloGuardada(): void {
  localStorage.removeItem(LLAVE_SESION_MODULO);
  localStorage.removeItem(LLAVE_ULTIMO_TICKET_MODULO);
}

export function esErrorSesionModuloInvalida(error: unknown): boolean {
  const respuesta = error as { error?: unknown; message?: string };
  const textos = extraerTextosError(respuesta.error);

  if (respuesta.message) {
    textos.push(respuesta.message);
  }

  const texto = textos.join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return texto.includes('counter_session_not_found') ||
    texto.includes('sesion de ventanilla no existe') ||
    texto.includes('sesion de modulo no existe') ||
    texto.includes('sesion de atencion no esta activa') ||
    texto.includes('ya fue cerrada');
}

function extraerTextosError(valor: unknown): string[] {
  if (!valor) {
    return [];
  }

  if (typeof valor === 'string') {
    return [valor];
  }

  if (Array.isArray(valor)) {
    return valor.map(item => String(item));
  }

  if (typeof valor !== 'object') {
    return [String(valor)];
  }

  const error = valor as {
    title?: string;
    detail?: string;
    errorCode?: string;
    extensions?: { errorCode?: string };
  };
  const textos = [error.title, error.detail, error.errorCode, error.extensions?.errorCode]
    .filter((item): item is string => typeof item === 'string' && item.length > 0);

  return textos;
}

export interface AbrirSesionModuloRequest {
  branchId: number;
  counterId: number;
}

export interface SesionModuloDTO {
  counterSessionId: number;
  branchId: number;
  counterId: number;
  staffId: number;
  startedAt: string;
  latestCalledTicket?: TicketLlamadoDTO | null;
  isPaused?: boolean;
}

export interface LlamarSiguienteRequest {
  queueId: number | null;
}

export interface RellamarTicketRequest {
  ticketId: number;
}

export interface TicketLlamadoDTO {
  hasTicket: boolean;
  ticketId: number | null;
  issuedCode: string | null;
  queueName: string | null;
  serviceName: string | null;
  counterName: string | null;
  issuedAt?: string | null;
  firstCalledAt: string | null;
  message: string | null;
  ticketCallId?: number | null;
  callAttempt?: number | null;
  callType?: string | null;
  calledAt?: string | null;
}

export interface PausarSesionModuloRequest {
  pauseReasonId: number;
  notes: string | null;
}

export interface PausarFilaRequest {
  branchId: number;
  pauseReasonId: number;
  notes: string | null;
}

export interface ReanudarFilaRequest {
  branchId: number;
}

export interface TicketsEsperaQuery {
  page: number;
  pageSize: number;
  branchId: number | null;
  queueId: number | null;
  serviceId: number | null;
  priorityId: number | null;
  sourceId: number | null;
}

export interface TicketEsperaDTO {
  ticketId: number;
  branchId: number;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  issuedCode: string;
  priorityId: number;
  priorityName: string;
  priorityWeight: number;
  sourceId: number;
  sourceName: string;
  issuedAt: string;
  positionInQueue: number;
}

export interface TicketMetricasQuery {
  page: number;
  pageSize: number;
  branchId: number | null;
  queueId: number | null;
  serviceId: number | null;
  priorityId: number | null;
  sourceId: number | null;
  statusId: number | null;
  staffId: number | null;
  ticketDateFrom: string | null;
  ticketDateTo: string | null;
  search: string | null;
}

export interface TicketMetricaDTO {
  ticketId: number;
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  priorityId: number;
  priorityName: string;
  sourceId: number;
  sourceName: string;
  currentStatusId: number;
  statusName: string;
  ticketDate: string;
  issuedCode: string;
  customerName: string | null;
  customerDocument: string | null;
  issuedAt: string;
  firstCalledAt: string | null;
  serviceStartedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  noShowAt: string | null;
  waitingSeconds: number | null;
  serviceSeconds: number | null;
  totalSeconds: number | null;
}

export interface TicketEstadoWorkflowDTO {
  ticketId: number;
  branchId: number;
  queueId: number;
  serviceId: number;
  issuedCode: string;
  currentStatusId: number;
  currentStatusCode: string;
  currentStatusName: string;
  issuedAt: string;
  firstCalledAt: string | null;
  serviceStartedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  noShowAt: string | null;
  notes: string | null;
}

export interface TicketTimelineDTO {
  ticket: TicketTimelineSummaryDTO;
  events: TicketTimelineEventDTO[];
}

export interface TicketTimelineSummaryDTO {
  ticketId: number;
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  currentStatusId: number;
  currentStatusName: string;
  issuedCode: string;
  priorityName: string;
  sourceName: string;
  customerName: string | null;
  customerDocument: string | null;
  issuedAt: string;
}

export interface TicketTimelineEventDTO {
  eventType: string;
  title: string;
  occurredAt: string;
  description: string | null;
  oldStatusId: number | null;
  oldStatusName: string | null;
  newStatusId: number | null;
  newStatusName: string | null;
  counterId: number | null;
  counterName: string | null;
  counterSessionId: number | null;
  callAttempt: number | null;
  callType: string | null;
  fromQueueId: number | null;
  fromQueueName: string | null;
  fromServiceId: number | null;
  fromServiceName: string | null;
  toQueueId: number | null;
  toQueueName: string | null;
  toServiceId: number | null;
  toServiceName: string | null;
  staffId: number | null;
  staffDisplayName: string | null;
  reason: string | null;
  metadataJson: string | null;
}

export interface SesionesActivasQuery {
  branchId: number | null;
}

export interface SesionActivaDTO {
  counterSessionId: number;
  branchId: number;
  branchName: string;
  counterId: number;
  counterName: string;
  staffId: number;
  staffDisplayName: string;
  startedAt: string;
  openMinutes: number;
  isPaused: boolean;
  pausedAt: string | null;
  pauseReasonName: string | null;
  currentTicket: SesionActivaTicketDTO | null;
}

export interface SesionActivaTicketDTO {
  ticketId: number;
  issuedCode: string;
  currentStatusId: number;
  currentStatusName: string;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  callAttempt: number;
  callType: string;
  calledAt: string;
}

export interface ForzarCierreSesionRequest {
  reason: string | null;
}

export interface QueueServiceSelectOptionDTO extends SelectOptionDTO {
  value: number;
  label: string;
  queueServiceId: number;
  branchId: number;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  sortOrder: number;
  allowPriority: boolean;
  isActive: boolean;
}

export interface IniciarAtencionTicketRequest {
  counterSessionId: number;
}

export interface CompletarTicketRequest {
  counterSessionId: number;
  notes: string | null;
}

export interface NoShowTicketRequest {
  counterSessionId: number;
  reason: string | null;
}

export interface CancelarTicketRequest {
  branchId: number;
  reason: string | null;
}

export interface TransferirTicketRequest {
  branchId: number;
  toQueueServiceId: number;
  reason: string | null;
}

export interface TransferenciaTicketResultadoDTO {
  ticketTransferId: number;
  ticketId: number;
  branchId: number;
  fromQueueId: number;
  fromQueueName: string;
  fromServiceId: number;
  fromServiceName: string;
  toQueueId: number;
  toQueueName: string;
  toServiceId: number;
  toServiceName: string;
  transferredByStaffId: number | null;
  transferredAt: string;
  reason: string | null;
  ticket: TicketEstadoWorkflowDTO;
}

export interface TotemServiciosDisponiblesQuery {
  page: number;
  pageSize: number;
  branchId: number;
  totemId: number;
  queueId: number | null;
  search: string | null;
}

export interface ServicioDisponibleTotemDTO {
  branchId: number;
  totemId: number;
  totemName: string;
  queueServiceId: number;
  queueId: number;
  queueName: string;
  ticketPrefix: string;
  serviceId: number;
  serviceName: string;
  serviceDescription: string | null;
  sortOrder: number;
  isVisible: boolean;
}

export interface EmitirTicketTotemRequest {
  branchId: number;
  queueServiceId: number;
  totemId: number;
  customerName: string;
  customerDocument: string;
  ticketDate: string | null;
}

export interface EmitirTicketRecepcionRequest {
  branchId: number;
  queueServiceId: number;
  priorityId: number | null;
  customerName: string;
  customerDocument: string;
  ticketDate: string | null;
}

export interface TicketEmitidoDTO {
  ticketId: number;
  issuedCode: string;
  ticketDate: string;
  issuedAt: string;
  queueName: string;
  serviceName: string;
  priorityName: string;
}

export interface PantallaPublicaUltimosLlamadosQuery {
  page: number;
  pageSize: number;
  branchId: number;
  displayId: number;
  queueId: number | null;
}

export interface UltimoLlamadoPantallaDTO {
  displayId: number;
  branchId: number;
  ticketCallId: number;
  ticketId: number;
  issuedCode: string;
  counterId: number;
  counterName: string;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  callAttempt: number;
  callType: string;
  calledAt: string;
}

export interface AuditoriaQuery {
  page: number;
  pageSize: number;
  branchId: number | null;
  entityName: string | null;
  entityId: string | null;
  actionName: string | null;
  ticketCode: string | null;
  deviceCode: string | null;
  staffId: number | null;
  occurredFrom: string | null;
  occurredTo: string | null;
  search: string | null;
}

export interface AuditoriaDTO {
  auditLogId: number;
  branchId: number | null;
  branchName: string | null;
  entityName: string;
  entityId: string | null;
  actionName: string;
  staffId: number | null;
  staffDisplayName: string | null;
  occurredAt: string;
  dataJson: string | null;
}

export interface LineaTiempoOperacionalQuery {
  page: number;
  pageSize: number;
  branchId: number | null;
  ticketId: number | null;
  ticketCode: string | null;
  counterSessionId: number | null;
  deviceType: string | null;
  deviceId: number | null;
  deviceCode: string | null;
  staffId: number | null;
  occurredFrom: string | null;
  occurredTo: string | null;
  search: string | null;
}

export interface LineaTiempoOperacionalDTO {
  eventId: string;
  source: string;
  auditLogId: number | null;
  branchId: number | null;
  branchName: string | null;
  occurredAt: string;
  category: string;
  severity: 'INFO' | 'WARNING' | 'ERROR' | string;
  title: string;
  description: string | null;
  entityName: string | null;
  entityId: string | null;
  actionName: string | null;
  ticketId: number | null;
  ticketCode: string | null;
  counterSessionId: number | null;
  counterId: number | null;
  counterName: string | null;
  queueId: number | null;
  queueName: string | null;
  serviceId: number | null;
  serviceName: string | null;
  deviceType: string | null;
  deviceId: number | null;
  deviceCode: string | null;
  staffId: number | null;
  staffDisplayName: string | null;
  dataJson: string | null;
}

export interface DashboardQuery {
  branchId: number | null;
  queueId: number | null;
  serviceId: number | null;
  sourceId: number | null;
  ticketDateFrom: string | null;
  ticketDateTo: string | null;
}

export interface DashboardSlaQuery extends DashboardQuery {
  slaWaitingMinutes: number;
}

export interface StaffProductivityQuery extends DashboardQuery {
  page: number;
  pageSize: number;
  staffId: number | null;
}

export interface TicketsIssuedByDayDTO {
  ticketDate: string;
  issuedTickets: number;
}

export interface TicketsIssuedByHourDTO {
  hour: number;
  issuedTickets: number;
}

export interface AverageTimesDTO {
  ticketCount: number;
  calledTickets: number;
  startedTickets: number;
  completedTickets: number;
  averageWaitingSeconds: number | null;
  averageServiceSeconds: number | null;
  averageTotalSeconds: number | null;
}

export interface TicketOutcomesDTO {
  totalTickets: number;
  waitingTickets: number;
  calledTickets: number;
  inServiceTickets: number;
  completedTickets: number;
  noShowTickets: number;
  cancelledTickets: number;
  transferredTickets: number;
  completedRate: number;
  noShowRate: number;
  cancelledRate: number;
}

export interface StaffProductivityDTO {
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  staffId: number;
  staffDisplayName: string;
  calledTickets: number;
  startedTickets: number;
  completedTickets: number;
  noShowTickets: number;
  cancelledTickets: number;
  transferredTickets: number;
  averageServiceSeconds: number | null;
}

export interface QueueSlaDTO {
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  eligibleTickets: number;
  withinSlaTickets: number;
  breachedTickets: number;
  complianceRate: number;
  averageWaitingSeconds: number | null;
  status: 'GOOD' | 'WARNING' | 'CRITICAL' | 'NO_DATA' | string;
}

export interface QueueBacklogDTO {
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  waitingTickets: number;
  calledTickets: number;
  inServiceTickets: number;
  totalOpenTickets: number;
}

export interface QueueAverageWaitDTO {
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  ticketCount: number;
  averageWaitingSeconds: number | null;
}

export interface OutcomeBreakdownDTO {
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  noShowTickets: number;
  cancelledTickets: number;
  totalTickets: number;
}

export type ReportGranularity = 'DAY' | 'WEEK' | 'MONTH';

export interface TicketReportQuery {
  branchId: number | null;
  queueId: number | null;
  serviceId: number | null;
  priorityId: number | null;
  sourceId: number | null;
  statusId: number | null;
  staffId: number | null;
  ticketDateFrom: string | null;
  ticketDateTo: string | null;
  granularity: ReportGranularity;
  search: string | null;
  slaWaitingMinutes: number;
}

export interface TicketReportSummaryDTO {
  generatedAt: string;
  ticketDateFrom: string;
  ticketDateTo: string;
  granularity: ReportGranularity;
  slaWaitingSeconds: number;
  totals: TicketReportTotalsDTO;
  averageTimes: TicketReportAverageTimesDTO;
  sla: TicketReportSlaDTO;
  periods: TicketReportPeriodDTO[];
  breakdowns: TicketReportBreakdownsDTO;
}

export interface TicketReportTotalsDTO {
  totalTickets: number;
  waitingTickets: number;
  calledTickets: number;
  inServiceTickets: number;
  completedTickets: number;
  noShowTickets: number;
  cancelledTickets: number;
  transferredTickets: number;
  completedRate: number;
  noShowRate: number;
  cancelledRate: number;
}

export interface TicketReportAverageTimesDTO {
  averageWaitingSeconds: number | null;
  averageServiceSeconds: number | null;
  averageTotalSeconds: number | null;
}

export interface TicketReportSlaDTO {
  targetWaitingSeconds: number;
  eligibleTickets: number;
  withinTargetTickets: number;
  breachedTickets: number;
  complianceRate: number;
  averageWaitingSeconds: number | null;
  maxWaitingSeconds: number | null;
  status: 'GOOD' | 'WARNING' | 'CRITICAL' | 'NO_DATA' | string;
}

export interface TicketReportPeriodDTO {
  periodKey: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  issuedTickets: number;
  completedTickets: number;
  noShowTickets: number;
  cancelledTickets: number;
  transferredTickets: number;
  averageWaitingSeconds: number | null;
  averageServiceSeconds: number | null;
  averageTotalSeconds: number | null;
  slaEligibleTickets: number;
  slaWithinTargetTickets: number;
  slaBreachedTickets: number;
  slaComplianceRate: number;
  slaStatus: 'GOOD' | 'WARNING' | 'CRITICAL' | 'NO_DATA' | string;
}

export interface TicketReportBreakdownsDTO {
  byBranch: TicketReportBreakdownItemDTO[];
  bySource: TicketReportBreakdownItemDTO[];
  byPriority: TicketReportBreakdownItemDTO[];
  byBranchProductivity: TicketReportBranchProductivityDTO[];
  byHour: TicketReportHourlyDTO[];
  byService: TicketReportServiceRankingDTO[];
  byOutcome: TicketReportOutcomeItemDTO[];
  byQueueSla: TicketReportQueueSlaDTO[];
}

export interface TicketReportBreakdownItemDTO {
  key: string;
  label: string;
  totalTickets: number;
  percentage: number;
  averageWaitingSeconds: number | null;
  slaComplianceRate: number;
  slaStatus: 'GOOD' | 'WARNING' | 'CRITICAL' | 'NO_DATA' | string;
}

export interface TicketReportBranchProductivityDTO {
  key: string;
  branchName: string;
  totalTickets: number;
  completedTickets: number;
  noShowTickets: number;
  cancelledTickets: number;
  transferredTickets: number;
  completedRate: number;
  noShowRate: number;
  cancelledRate: number;
  averageWaitingSeconds: number | null;
  averageServiceSeconds: number | null;
}

export interface TicketReportHourlyDTO {
  hour: number;
  hourLabel: string;
  issuedTickets: number;
  completedTickets: number;
  noShowTickets: number;
  cancelledTickets: number;
  averageWaitingSeconds: number | null;
  averageServiceSeconds: number | null;
  slaComplianceRate: number;
  slaStatus: 'GOOD' | 'WARNING' | 'CRITICAL' | 'NO_DATA' | string;
}

export interface TicketReportServiceRankingDTO {
  key: string;
  branchName: string;
  queueName: string;
  serviceName: string;
  totalTickets: number;
  completedTickets: number;
  noShowTickets: number;
  cancelledTickets: number;
  percentage: number;
  completedRate: number;
  noShowRate: number;
  cancelledRate: number;
  averageWaitingSeconds: number | null;
  averageServiceSeconds: number | null;
  slaComplianceRate: number;
  slaStatus: 'GOOD' | 'WARNING' | 'CRITICAL' | 'NO_DATA' | string;
}

export interface TicketReportOutcomeItemDTO {
  key: string;
  label: string;
  tickets: number;
  rate: number;
}

export interface TicketReportQueueSlaDTO {
  key: string;
  branchName: string;
  queueName: string;
  totalTickets: number;
  eligibleTickets: number;
  withinTargetTickets: number;
  breachedTickets: number;
  complianceRate: number;
  averageWaitingSeconds: number | null;
  status: 'GOOD' | 'WARNING' | 'CRITICAL' | 'NO_DATA' | string;
}

export interface OperationalMonitoringQuery {
  branchId: number | null;
  stuckWaitingMinutes: number;
  stuckCalledMinutes: number;
  stuckInServiceMinutes: number;
  deviceOfflineMinutes: number;
  longSessionHours: number;
  recentEventsHours: number;
}

export interface RegisterOperationalEventRequest {
  eventType: string;
  severity: 'INFO' | 'WARNING' | 'ERROR';
  branchId: number | null;
  deviceType: string | null;
  deviceId: number | null;
  area: string | null;
  message: string | null;
  details: string | null;
}

export interface OperationalMonitoringSummaryDTO {
  generatedAt: string;
  thresholds: OperationalMonitoringThresholdsDTO;
  status: OperationalMonitoringStatusDTO;
  devices: DeviceMonitoringDTO;
  tickets: TicketBacklogMonitoringDTO;
  counterSessions: CounterSessionMonitoringDTO;
  queuePauses: QueuePauseMonitoringDTO;
  realtime: OperationalEventMonitoringDTO;
  printing: OperationalEventMonitoringDTO;
}

export interface OperationalMonitoringThresholdsDTO {
  stuckWaitingMinutes: number;
  stuckCalledMinutes: number;
  stuckInServiceMinutes: number;
  deviceOfflineMinutes: number;
  longSessionHours: number;
  recentEventsHours: number;
}

export interface OperationalMonitoringStatusDTO {
  level: 'ok' | 'warning' | 'critical' | string;
  label: string;
  criticalCount: number;
  warningCount: number;
}

export interface DeviceMonitoringDTO {
  total: number;
  online: number;
  offline: number;
  withoutHeartbeat: number;
  totems: DeviceTypeMonitoringDTO;
  publicDisplays: DeviceTypeMonitoringDTO;
  offlineDevices: DeviceMonitoringItemDTO[];
}

export interface DeviceTypeMonitoringDTO {
  total: number;
  online: number;
  offline: number;
  withoutHeartbeat: number;
}

export interface DeviceMonitoringItemDTO {
  deviceType: string;
  deviceId: number;
  branchId: number;
  branchName: string;
  code: string;
  name: string;
  lastHeartbeatAt: string | null;
  minutesSinceHeartbeat: number | null;
}

export interface TicketBacklogMonitoringDTO {
  waitingTotal: number;
  calledTotal: number;
  inServiceTotal: number;
  stuckWaiting: number;
  stuckCalled: number;
  stuckInService: number;
  stuckTickets: StuckTicketDTO[];
}

export interface StuckTicketDTO {
  ticketId: number;
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  issuedCode: string;
  statusName: string;
  referenceAt: string;
  minutesInState: number;
}

export interface CounterSessionMonitoringDTO {
  openTotal: number;
  pausedTotal: number;
  longOpenTotal: number;
  sessions: CounterSessionMonitoringItemDTO[];
}

export interface CounterSessionMonitoringItemDTO {
  counterSessionId: number;
  branchId: number;
  branchName: string;
  counterId: number;
  counterName: string;
  staffId: number;
  staffDisplayName: string;
  startedAt: string;
  openMinutes: number;
  isPaused: boolean;
  pausedAt: string | null;
}

export interface QueuePauseMonitoringDTO {
  pausedTotal: number;
  queues: QueuePauseMonitoringItemDTO[];
}

export interface QueuePauseMonitoringItemDTO {
  queuePauseId: number;
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  pauseReasonName: string;
  pausedAt: string;
  pausedMinutes: number;
  notes: string | null;
}

export interface OperationalEventMonitoringDTO {
  errors: number;
  warnings: number;
  recentEvents: OperationalEventItemDTO[];
}

export interface OperationalEventItemDTO {
  auditLogId: number;
  occurredAt: string;
  branchId: number | null;
  branchName: string | null;
  eventType: string;
  severity: 'INFO' | 'WARNING' | 'ERROR' | string;
  area: string | null;
  message: string | null;
  details: string | null;
}
