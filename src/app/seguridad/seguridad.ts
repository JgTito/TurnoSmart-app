export interface CredencialesUsuarioDTO {
  email: string;
  password: string;
}

export interface SucursalSesionDTO {
  branchId: number;
  branchName: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface FilaSesionDTO {
  branchId: number;
  branchName: string;
  queueId: number;
  queueName: string;
  canCall: boolean;
  isActive: boolean;
}

export interface RespuestaAutenticacionDTO {
  userId: string;
  email: string;
  userName: string;
  displayName: string;
  staffId: number | null;
  roles: string[];
  branches: SucursalSesionDTO[];
  queues: FilaSesionDTO[];
  branchContextLoaded: boolean;
  token: string;
  expiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export type RespuestaAutenticacionApi = Partial<RespuestaAutenticacionDTO> & Record<string, unknown>;

export const rolesTurnoSmart = {
  superAdmin: 'SuperAdmin',
  administradorSede: 'AdministradorSede',
  supervisor: 'Supervisor',
  funcionario: 'Funcionario'
} as const;

export const rolesConfiguracion = [
  rolesTurnoSmart.superAdmin,
  rolesTurnoSmart.administradorSede
] as const;

export const rolesSistema = [
  rolesTurnoSmart.superAdmin
] as const;

export const rolesOperacion = [
  rolesTurnoSmart.superAdmin,
  rolesTurnoSmart.administradorSede,
  rolesTurnoSmart.supervisor
] as const;

export const rolesAtencion = [
  rolesTurnoSmart.superAdmin,
  rolesTurnoSmart.administradorSede,
  rolesTurnoSmart.supervisor,
  rolesTurnoSmart.funcionario
] as const;
