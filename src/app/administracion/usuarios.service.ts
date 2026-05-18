import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable, of } from 'rxjs';
import { environment } from '../../environments/environment';
import { PagedResult } from '../compartidos/modelos/paged-result';
import { SeguridadService } from '../seguridad/seguridad.service';
import {
  ActualizarUsuarioRequest,
  ActualizarStaffBranchRequest,
  ActualizarStaffQueueRequest,
  CrearStaffBranchRequest,
  CrearStaffQueueRequest,
  CrearUsuarioRequest,
  ResetearContrasenaRequest,
  RolUsuarioDTO,
  SelectAdministracionDTO,
  StaffBranchDTO,
  StaffQueueDTO,
  UsuarioAdministracionDTO,
  UsuarioAdministracionQuery
} from './usuarios';

@Injectable({ providedIn: 'root' })
export class UsuariosService {
  private http = inject(HttpClient);
  private seguridadService = inject(SeguridadService);
  private urlBase = environment.apiURL;

  obtener(query: UsuarioAdministracionQuery): Observable<PagedResult<UsuarioAdministracionDTO>> {
    return this.http.get<PagedResult<UsuarioAdministracionDTO>>(`${this.urlBase}/administration/users`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerRoles(): Observable<RolUsuarioDTO[]> {
    return this.http.get<RolUsuarioDTO[]>(`${this.urlBase}/selects/roles`);
  }

  obtenerPorId(userId: string): Observable<UsuarioAdministracionDTO> {
    return this.http.get<UsuarioAdministracionDTO>(`${this.urlBase}/administration/users/${encodeURIComponent(userId)}`);
  }

  crear(request: CrearUsuarioRequest): Observable<UsuarioAdministracionDTO> {
    return this.http.post<UsuarioAdministracionDTO>(`${this.urlBase}/administration/users`, request);
  }

  actualizar(userId: string, request: ActualizarUsuarioRequest): Observable<UsuarioAdministracionDTO> {
    return this.http.put<UsuarioAdministracionDTO>(
      `${this.urlBase}/administration/users/${encodeURIComponent(userId)}`,
      request
    );
  }

  desactivar(userId: string): Observable<void> {
    return this.http.delete<void>(`${this.urlBase}/administration/users/${encodeURIComponent(userId)}`);
  }

  resetearContrasena(userId: string, request: ResetearContrasenaRequest): Observable<void> {
    return this.http.post<void>(
      `${this.urlBase}/administration/users/${encodeURIComponent(userId)}/reset-password`,
      request
    );
  }

  obtenerSedes(search: string | null = null): Observable<SelectAdministracionDTO[]> {
    return this.http.get<SelectAdministracionDTO[]>(`${this.urlBase}/selects/branches`, {
      params: this.construirParams({ search, take: 50 })
    }).pipe(
      map(opciones => this.seguridadService.filtrarOpcionesSede(opciones))
    );
  }

  obtenerFilas(branchId: number, search: string | null = null): Observable<SelectAdministracionDTO[]> {
    if (!this.seguridadService.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<SelectAdministracionDTO[]>(`${this.urlBase}/selects/service-queues`, {
      params: this.construirParams({ branchId, search, take: 50 })
    }).pipe(
      map(opciones => this.seguridadService.filtrarOpcionesFila(opciones, branchId))
    );
  }

  obtenerSedesFuncionario(staffId: number): Observable<PagedResult<StaffBranchDTO>> {
    return this.http.get<PagedResult<StaffBranchDTO>>(`${this.urlBase}/administration/staff-branches`, {
      params: this.construirParams({ page: 1, pageSize: 200, staffId })
    });
  }

  asignarSedeFuncionario(request: CrearStaffBranchRequest): Observable<StaffBranchDTO> {
    return this.http.post<StaffBranchDTO>(`${this.urlBase}/administration/staff-branches`, request);
  }

  actualizarSedeFuncionario(
    staffId: number,
    branchId: number,
    request: ActualizarStaffBranchRequest
  ): Observable<StaffBranchDTO> {
    return this.http.put<StaffBranchDTO>(
      `${this.urlBase}/administration/staff-branches/${staffId}/${branchId}`,
      request
    );
  }

  desactivarSedeFuncionario(staffId: number, branchId: number): Observable<void> {
    return this.http.delete<void>(`${this.urlBase}/administration/staff-branches/${staffId}/${branchId}`);
  }

  obtenerFilasFuncionario(staffId: number): Observable<PagedResult<StaffQueueDTO>> {
    return this.http.get<PagedResult<StaffQueueDTO>>(`${this.urlBase}/administration/staff-queues`, {
      params: this.construirParams({ page: 1, pageSize: 200, staffId })
    });
  }

  asignarFilaFuncionario(request: CrearStaffQueueRequest): Observable<StaffQueueDTO> {
    return this.http.post<StaffQueueDTO>(`${this.urlBase}/administration/staff-queues`, request);
  }

  actualizarFilaFuncionario(
    staffId: number,
    branchId: number,
    queueId: number,
    request: ActualizarStaffQueueRequest
  ): Observable<StaffQueueDTO> {
    return this.http.put<StaffQueueDTO>(
      `${this.urlBase}/administration/staff-queues/${staffId}/${branchId}/${queueId}`,
      request
    );
  }

  desactivarFilaFuncionario(staffId: number, branchId: number, queueId: number): Observable<void> {
    return this.http.delete<void>(`${this.urlBase}/administration/staff-queues/${staffId}/${branchId}/${queueId}`);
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
}
