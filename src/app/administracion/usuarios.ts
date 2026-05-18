export interface UsuarioAdministracionQuery {
  page: number;
  pageSize: number;
  search: string | null;
  branchId: number | null;
  role: string | null;
  isLockedOut: boolean | null;
  hasActiveStaff: boolean | null;
}

export interface UsuarioAdministracionDTO {
  userId: string;
  email: string;
  userName: string;
  displayName: string | null;
  emailConfirmed: boolean;
  isLockedOut: boolean;
  lockoutEnd: string | null;
  staffId: number | null;
  staffDisplayName: string | null;
  staffIsActive: boolean | null;
  roles: string[];
}

export interface RolUsuarioDTO {
  value: string;
  label: string;
  description: string | null;
}

export interface CrearUsuarioRequest {
  email: string;
  password: string;
  displayName: string;
  roles: string[];
  emailConfirmed: boolean;
  createStaff: boolean;
  staffCode: string | null;
  staffIsActive: boolean;
}

export interface ActualizarUsuarioRequest {
  email: string;
  displayName: string;
  roles: string[];
  emailConfirmed: boolean;
  isLockedOut: boolean;
  staffIsActive: boolean;
}

export interface ResetearContrasenaRequest {
  newPassword: string;
}

export interface SelectAdministracionDTO {
  value: string | number | boolean;
  label: string;
  branchId?: number;
  code?: string | null;
  isActive?: boolean;
}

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
