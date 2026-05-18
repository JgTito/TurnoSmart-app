export interface MiPerfilSucursalDTO {
  branchId: number;
  branchName: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface MiPerfilFilaDTO {
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  canCall: boolean;
  isActive: boolean;
}

export interface MiPerfilDTO {
  userId: string;
  email: string;
  userName: string;
  displayName: string | null;
  staffId: number | null;
  staffCode: string | null;
  staffDisplayName: string | null;
  staffEmail: string | null;
  staffIsActive: boolean | null;
  roles: string[];
  branches: MiPerfilSucursalDTO[];
  queues: MiPerfilFilaDTO[];
}

export interface ActualizarMiPerfilRequest {
  displayName: string;
}

export interface CambiarMiPasswordRequest {
  currentPassword: string;
  newPassword: string;
}
