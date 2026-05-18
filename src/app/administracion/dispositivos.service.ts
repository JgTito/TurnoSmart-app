import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { PagedResult } from '../compartidos/modelos/paged-result';
import { SeguridadService } from '../seguridad/seguridad.service';
import {
  ActualizarDispositivoRequest,
  ActualizarServicioTotemRequest,
  CrearFilaPantallaRequest,
  CrearServicioTotemRequest,
  DispositivoAdministradoDTO,
  DispositivoAdministradoQuery,
  FilaPantallaDTO,
  PaqueteProvisionamientoDispositivoDTO,
  PantallaPublicaConfiguracionDTO,
  ProvisionarDispositivoRequest,
  RegenerarSecretoDispositivoRequest,
  SelectOptionDTO,
  ServicioTotemDTO,
  TotemConfiguracionDTO
} from './dispositivos';

@Injectable({ providedIn: 'root' })
export class DispositivosService {
  private http = inject(HttpClient);
  private seguridadService = inject(SeguridadService);
  private urlBase = environment.apiURL;

  obtenerSucursales(): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/branches`).pipe(
      map(opciones => this.seguridadService.filtrarOpcionesSede(opciones))
    );
  }

  obtener(query: DispositivoAdministradoQuery): Observable<PagedResult<DispositivoAdministradoDTO>> {
    return this.http.get<PagedResult<DispositivoAdministradoDTO>>(`${this.urlBase}/device-management/devices`, {
      params: this.construirParams({ ...query })
    });
  }

  obtenerTotem(totemId: number): Observable<TotemConfiguracionDTO> {
    return this.http.get<TotemConfiguracionDTO>(`${this.urlBase}/configuration/totem-devices/${totemId}`);
  }

  actualizarTotem(totemId: number, request: ActualizarDispositivoRequest): Observable<TotemConfiguracionDTO> {
    return this.http.put<TotemConfiguracionDTO>(
      `${this.urlBase}/configuration/totem-devices/${totemId}`,
      request
    );
  }

  obtenerPantalla(displayId: number): Observable<PantallaPublicaConfiguracionDTO> {
    return this.http.get<PantallaPublicaConfiguracionDTO>(
      `${this.urlBase}/configuration/public-display-devices/${displayId}`
    );
  }

  actualizarPantalla(
    displayId: number,
    request: ActualizarDispositivoRequest
  ): Observable<PantallaPublicaConfiguracionDTO> {
    return this.http.put<PantallaPublicaConfiguracionDTO>(
      `${this.urlBase}/configuration/public-display-devices/${displayId}`,
      request
    );
  }

  provisionarTotem(request: ProvisionarDispositivoRequest): Observable<PaqueteProvisionamientoDispositivoDTO> {
    return this.http.post<PaqueteProvisionamientoDispositivoDTO>(
      `${this.urlBase}/device-management/totems/provision`,
      request
    );
  }

  provisionarPantalla(request: ProvisionarDispositivoRequest): Observable<PaqueteProvisionamientoDispositivoDTO> {
    return this.http.post<PaqueteProvisionamientoDispositivoDTO>(
      `${this.urlBase}/device-management/public-displays/provision`,
      request
    );
  }

  regenerarSecretoTotem(
    totemId: number,
    request: RegenerarSecretoDispositivoRequest
  ): Observable<PaqueteProvisionamientoDispositivoDTO> {
    return this.http.post<PaqueteProvisionamientoDispositivoDTO>(
      `${this.urlBase}/device-management/totems/${totemId}/secret/regenerate`,
      request
    );
  }

  regenerarSecretoPantalla(
    displayId: number,
    request: RegenerarSecretoDispositivoRequest
  ): Observable<PaqueteProvisionamientoDispositivoDTO> {
    return this.http.post<PaqueteProvisionamientoDispositivoDTO>(
      `${this.urlBase}/device-management/public-displays/${displayId}/secret/regenerate`,
      request
    );
  }

  obtenerFilas(branchId: number): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/service-queues`, {
      params: this.construirParams({ branchId })
    });
  }

  obtenerServiciosDeFila(branchId: number, queueId: number | null): Observable<SelectOptionDTO[]> {
    return this.http.get<SelectOptionDTO[]>(`${this.urlBase}/selects/queue-services`, {
      params: this.construirParams({ branchId, queueId })
    });
  }

  obtenerServiciosTotem(
    branchId: number,
    totemId: number
  ): Observable<PagedResult<ServicioTotemDTO>> {
    return this.http.get<PagedResult<ServicioTotemDTO>>(`${this.urlBase}/administration/totem-queue-services`, {
      params: this.construirParams({ page: 1, pageSize: 200, branchId, totemId })
    });
  }

  crearServicioTotem(request: CrearServicioTotemRequest): Observable<ServicioTotemDTO> {
    return this.http.post<ServicioTotemDTO>(`${this.urlBase}/administration/totem-queue-services`, request);
  }

  actualizarServicioTotem(
    item: ServicioTotemDTO,
    request: ActualizarServicioTotemRequest
  ): Observable<ServicioTotemDTO> {
    return this.http.put<ServicioTotemDTO>(
      `${this.urlBase}/administration/totem-queue-services/${item.branchId}/${item.totemId}/${item.queueId}/${item.serviceId}`,
      request
    );
  }

  ocultarServicioTotem(item: ServicioTotemDTO): Observable<void> {
    return this.http.delete<void>(
      `${this.urlBase}/administration/totem-queue-services/${item.branchId}/${item.totemId}/${item.queueId}/${item.serviceId}`
    );
  }

  obtenerFilasPantalla(
    branchId: number,
    displayId: number
  ): Observable<PagedResult<FilaPantallaDTO>> {
    return this.http.get<PagedResult<FilaPantallaDTO>>(`${this.urlBase}/administration/display-queues`, {
      params: this.construirParams({ page: 1, pageSize: 200, branchId, displayId })
    });
  }

  crearFilaPantalla(request: CrearFilaPantallaRequest): Observable<FilaPantallaDTO> {
    return this.http.post<FilaPantallaDTO>(`${this.urlBase}/administration/display-queues`, request);
  }

  eliminarFilaPantalla(item: FilaPantallaDTO): Observable<void> {
    return this.http.delete<void>(
      `${this.urlBase}/administration/display-queues/${item.branchId}/${item.displayId}/${item.queueId}`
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
}
