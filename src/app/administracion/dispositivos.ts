export type TipoDispositivoAdministrado = 'TOTEM' | 'PUBLIC_DISPLAY';
export type EstadoConexionDispositivo = 'ONLINE' | 'OFFLINE' | 'WITHOUT_HEARTBEAT';

export interface SelectOptionDTO {
  value: number;
  label: string;
  branchId?: number;
  queueId?: number;
  serviceId?: number;
  code?: string;
  isActive?: boolean;
}

export interface DispositivoAdministradoQuery {
  page: number;
  pageSize: number;
  branchId: number | null;
  deviceType: string | null;
  connectivityStatus: string | null;
  search: string | null;
  isActive: boolean | null;
  offlineMinutes: number;
}

export interface DispositivoAdministradoDTO {
  deviceType: TipoDispositivoAdministrado;
  deviceId: number;
  branchId: number;
  branchName: string;
  code: string;
  name: string;
  locationDescription: string | null;
  hasDeviceSecret: boolean;
  lastHeartbeatAt: string | null;
  minutesSinceHeartbeat: number | null;
  isOnline: boolean;
  connectivityStatus: EstadoConexionDispositivo;
  isActive: boolean;
  createdAt: string;
}

export interface ProvisionarDispositivoRequest {
  branchId: number;
  code: string | null;
  name: string;
  locationDescription: string | null;
  isActive: boolean;
}

export interface RegenerarSecretoDispositivoRequest {
  reason: string | null;
}

export interface PaqueteProvisionamientoDispositivoDTO {
  device: DispositivoAdministradoDTO;
  deviceSecret: string;
  loginRoute: string;
  loginEndpoint: string;
  issuedAt: string;
}

export interface DispositivoConfiguracionDTO {
  branchId: number;
  branchName: string;
  code: string;
  name: string;
  locationDescription: string | null;
  hasDeviceSecret: boolean;
  lastHeartbeatAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface TotemConfiguracionDTO extends DispositivoConfiguracionDTO {
  totemId: number;
}

export interface PantallaPublicaConfiguracionDTO extends DispositivoConfiguracionDTO {
  displayId: number;
}

export interface ActualizarDispositivoRequest {
  branchId: number;
  code: string;
  name: string;
  locationDescription: string | null;
  deviceSecret: string | null;
  isActive: boolean;
}

export interface ServicioTotemDTO {
  branchId: number;
  branchName: string;
  totemId: number;
  totemName: string;
  queueId: number;
  queueName: string;
  serviceId: number;
  serviceName: string;
  sortOrder: number;
  isVisible: boolean;
}

export interface CrearServicioTotemRequest {
  branchId: number;
  totemId: number;
  queueId: number;
  serviceId: number;
  sortOrder: number;
  isVisible: boolean;
}

export interface ActualizarServicioTotemRequest {
  sortOrder: number;
  isVisible: boolean;
}

export interface FilaPantallaDTO {
  branchId: number;
  branchName: string;
  displayId: number;
  displayName: string;
  queueId: number;
  queueName: string;
}

export interface CrearFilaPantallaRequest {
  branchId: number;
  displayId: number;
  queueId: number;
}
