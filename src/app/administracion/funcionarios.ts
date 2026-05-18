export interface SelectOptionDTO {
  value: number | string | boolean;
  label: string;
  branchId?: number;
  code?: string | null;
  isActive?: boolean;
}

export interface UsuarioIdentidadOptionDTO {
  userId: string;
  email: string;
  displayName: string | null;
  staffId: number | null;
  isLockedOut: boolean;
  staffIsActive: boolean | null;
}

export interface FuncionarioQuery {
  page: number;
  pageSize: number;
  branchId: number | null;
  search: string | null;
  isActive: boolean | null;
}

export interface FuncionarioDTO {
  staffId: number;
  identityUserId: string | null;
  code: string | null;
  displayName: string;
  email: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface CrearFuncionarioRequest {
  identityUserId: string | null;
  code: string | null;
  displayName: string;
  email: string | null;
  isActive: boolean;
}

export type ActualizarFuncionarioRequest = CrearFuncionarioRequest;

export interface StaffBranchDTO {
  staffId: number;
  staffDisplayName: string;
  branchId: number;
  branchName: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface CrearStaffBranchRequest {
  staffId: number;
  branchId: number;
  isDefault: boolean;
  isActive: boolean;
}

export interface ActualizarStaffBranchRequest {
  isDefault: boolean;
  isActive: boolean;
}

export interface StaffQueueDTO {
  staffId: number;
  staffDisplayName: string;
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  canCall: boolean;
  isActive: boolean;
}

export interface CrearStaffQueueRequest {
  staffId: number;
  branchId: number;
  queueId: number;
  canCall: boolean;
  isActive: boolean;
}

export interface ActualizarStaffQueueRequest {
  canCall: boolean;
  isActive: boolean;
}
