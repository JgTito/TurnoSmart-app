import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of } from 'rxjs';
import { environment } from '../../environments/environment';
import { PagedResult } from '../compartidos/modelos/paged-result';
import { SeguridadService } from '../seguridad/seguridad.service';
import {
  ActualizarFuncionarioRequest,
  ActualizarStaffBranchRequest,
  ActualizarStaffQueueRequest,
  CrearFuncionarioRequest,
  CrearStaffBranchRequest,
  CrearStaffQueueRequest,
  FuncionarioDTO,
  FuncionarioQuery,
  SelectOptionDTO,
  StaffBranchDTO,
  StaffQueueDTO,
  UsuarioIdentidadOptionDTO
} from './funcionarios';

@Injectable({ providedIn: 'root' })
export class FuncionariosService {
  private http = inject(HttpClient);
  private seguridadService = inject(SeguridadService);
  private urlBase = environment.apiURL;

  obtenerSucursales(search: string | null = null): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/branches`, {
      params: this.construirParams({ search, take: 50 })
    }).pipe(
      map(opciones => this.seguridadService.filtrarOpcionesSede(opciones))
    );
  }

  obtenerFilas(branchId: number | null, search: string | null = null): Observable<SelectOptionDTO[]> {
    if (branchId && !this.seguridadService.sedePermitida(branchId)) {
      return of([]);
    }

    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/service-queues`, {
      params: this.construirParams({ branchId, search, take: 50 })
    }).pipe(
      map(opciones => this.seguridadService.filtrarOpcionesFila(opciones, branchId))
    );
  }

  obtenerUsuariosIdentidad(): Observable<SelectOptionDTO[]> {
    return this.http.get<PagedResult<UsuarioIdentidadOptionDTO>>(`${this.urlBase}/administration/users`, {
      params: this.construirParams({ page: 1, pageSize: 200 })
    }).pipe(
      map(resultado => resultado.items.map(usuario => ({
        value: usuario.userId,
        label: this.etiquetaUsuario(usuario),
        isActive: !usuario.isLockedOut
      }))),
      catchError(() => of([]))
    );
  }

  obtener(query: FuncionarioQuery): Observable<PagedResult<FuncionarioDTO>> {
    return this.http.get<PagedResult<FuncionarioDTO>>(`${this.urlBase}/administration/staff`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerPorId(staffId: number): Observable<FuncionarioDTO> {
    return this.http.get<FuncionarioDTO>(`${this.urlBase}/administration/staff/${staffId}`);
  }

  crear(request: CrearFuncionarioRequest): Observable<FuncionarioDTO> {
    return this.http.post<FuncionarioDTO>(`${this.urlBase}/administration/staff`, request);
  }

  actualizar(staffId: number, request: ActualizarFuncionarioRequest): Observable<FuncionarioDTO> {
    return this.http.put<FuncionarioDTO>(`${this.urlBase}/administration/staff/${staffId}`, request);
  }

  desactivar(staffId: number): Observable<void> {
    return this.http.delete<void>(`${this.urlBase}/administration/staff/${staffId}`);
  }

  obtenerSedesFuncionario(staffId: number): Observable<PagedResult<StaffBranchDTO>> {
    return this.http.get<PagedResult<StaffBranchDTO>>(`${this.urlBase}/administration/staff-branches`, {
      params: this.construirParams({ staffId, page: 1, pageSize: 100 })
    });
  }

  crearSede(request: CrearStaffBranchRequest): Observable<StaffBranchDTO> {
    return this.http.post<StaffBranchDTO>(`${this.urlBase}/administration/staff-branches`, request);
  }

  actualizarSede(
    staffId: number,
    branchId: number,
    request: ActualizarStaffBranchRequest
  ): Observable<StaffBranchDTO> {
    return this.http.put<StaffBranchDTO>(
      `${this.urlBase}/administration/staff-branches/${staffId}/${branchId}`,
      request
    );
  }

  desactivarSede(staffId: number, branchId: number): Observable<void> {
    return this.http.delete<void>(`${this.urlBase}/administration/staff-branches/${staffId}/${branchId}`);
  }

  obtenerFilasFuncionario(staffId: number): Observable<PagedResult<StaffQueueDTO>> {
    return this.http.get<PagedResult<StaffQueueDTO>>(`${this.urlBase}/administration/staff-queues`, {
      params: this.construirParams({ staffId, page: 1, pageSize: 100 })
    });
  }

  crearFila(request: CrearStaffQueueRequest): Observable<StaffQueueDTO> {
    return this.http.post<StaffQueueDTO>(`${this.urlBase}/administration/staff-queues`, request);
  }

  actualizarFila(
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

  desactivarFila(staffId: number, branchId: number, queueId: number): Observable<void> {
    return this.http.delete<void>(
      `${this.urlBase}/administration/staff-queues/${staffId}/${branchId}/${queueId}`
    );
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

  private etiquetaUsuario(usuario: UsuarioIdentidadOptionDTO): string {
    const nombre = usuario.displayName?.trim() || usuario.email;
    const estadoUsuario = usuario.isLockedOut ? 'bloqueado' : 'activo';
    const estadoFuncionario = usuario.staffId
      ? usuario.staffIsActive
        ? 'funcionario activo'
        : 'funcionario inactivo'
      : 'sin funcionario';

    return `${nombre} - ${usuario.email} - ${estadoUsuario}, ${estadoFuncionario}`;
  }
}
