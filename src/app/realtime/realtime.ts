export const eventosTurnosRealtime = {
  ticketIssued: 'TicketIssued',
  ticketUpdated: 'TicketUpdated',
  ticketCalled: 'TicketCalled',
  ticketTransferred: 'TicketTransferred',
  publicDisplayTicketCalled: 'PublicDisplayTicketCalled',
  counterSessionOpened: 'CounterSessionOpened',
  counterSessionClosed: 'CounterSessionClosed',
  counterSessionPaused: 'CounterSessionPaused',
  counterSessionResumed: 'CounterSessionResumed',
  queuePaused: 'QueuePaused',
  queueResumed: 'QueueResumed',
  deviceOnline: 'DeviceOnline',
  deviceOffline: 'DeviceOffline'
} as const;

export interface TicketIssuedRealtimeDTO {
  ticketId: number;
  branchId: number;
  queueId: number;
  serviceId: number;
  issuedCode: string;
  queueName: string;
  serviceName: string;
  priorityName: string;
  ticketDate: string;
  issuedAt: string;
}

export interface TicketUpdatedRealtimeDTO {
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

export interface TicketCalledRealtimeDTO {
  ticketCallId: number;
  ticketId: number;
  branchId: number;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  issuedCode: string;
  counterId: number;
  counterName: string;
  counterSessionId: number;
  callAttempt: number;
  callType: string;
  calledAt: string;
  firstCalledAt: string | null;
}

export interface TicketTransferredRealtimeDTO {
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
  issuedCode: string;
  currentStatusId: number;
  currentStatusCode: string;
  currentStatusName: string;
  transferredByStaffId: number | null;
  transferredAt: string;
  reason: string | null;
}

export interface CounterSessionOpenedRealtimeDTO {
  counterSessionId: number;
  branchId: number;
  counterId: number;
  counterName: string;
  staffId: number;
  staffDisplayName: string;
  startedAt: string;
}

export interface CounterSessionClosedRealtimeDTO {
  counterSessionId: number;
  branchId: number;
  counterId: number;
  counterName: string;
  staffId: number;
  staffDisplayName: string;
  startedAt: string;
  endedAt: string;
  closeType: string;
}

export interface CounterSessionPausedRealtimeDTO {
  counterSessionPauseId: number;
  counterSessionId: number;
  branchId: number;
  counterId: number;
  counterName: string;
  staffId: number;
  staffDisplayName: string;
  pauseReasonId: number;
  pauseReasonName: string;
  pausedAt: string;
  notes: string | null;
}

export interface CounterSessionResumedRealtimeDTO {
  counterSessionPauseId: number;
  counterSessionId: number;
  branchId: number;
  counterId: number;
  counterName: string;
  staffId: number;
  staffDisplayName: string;
  pauseReasonId: number;
  pauseReasonName: string;
  pausedAt: string;
  resumedAt: string;
  notes: string | null;
}

export interface QueuePausedRealtimeDTO {
  queuePauseId: number;
  branchId: number;
  queueId: number;
  queueName: string;
  pauseReasonId: number;
  pauseReasonName: string;
  pausedByStaffId: number | null;
  pausedByStaffName: string | null;
  pausedAt: string;
  notes: string | null;
}

export interface QueueResumedRealtimeDTO {
  queuePauseId: number;
  branchId: number;
  queueId: number;
  queueName: string;
  pauseReasonId: number;
  pauseReasonName: string;
  resumedByStaffId: number | null;
  resumedByStaffName: string | null;
  pausedAt: string;
  resumedAt: string;
  notes: string | null;
}

export interface DeviceStatusRealtimeDTO {
  deviceType: string;
  deviceId: number;
  branchId: number;
  code: string;
  name: string;
  lastHeartbeatAt: string;
  status: string;
}

export interface FilaRealtimeSubscription {
  branchId: number;
  queueId: number;
}

export interface PantallaPublicaRealtimeSubscription {
  branchId: number;
  displayId: number;
}
