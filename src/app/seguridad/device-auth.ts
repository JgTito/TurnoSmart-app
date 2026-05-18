export type TipoDispositivo = 'TOTEM' | 'PUBLIC_DISPLAY';

export interface DeviceLoginRequest {
  branchId?: number | null;
  code: string;
  secret: string;
}

export interface DeviceAuthResponseApi {
  deviceType?: string;
  DeviceType?: string;
  deviceId?: number;
  DeviceId?: number;
  branchId?: number;
  BranchId?: number;
  branchName?: string;
  BranchName?: string;
  code?: string;
  Code?: string;
  name?: string;
  Name?: string;
  token?: string;
  Token?: string;
  expiresAt?: string;
  ExpiresAt?: string;
}

export interface DeviceAuthResponse {
  deviceType: TipoDispositivo;
  deviceId: number;
  branchId: number;
  branchName: string;
  code: string;
  name: string;
  token: string;
  expiresAt: string;
}
