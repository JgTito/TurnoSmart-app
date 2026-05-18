import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of } from 'rxjs';
import { environment } from '../../environments/environment';
import { PagedResult } from '../compartidos/modelos/paged-result';
import { SeguridadService } from '../seguridad/seguridad.service';
import { OpcionMantenedor } from './mantenedores';

type Registro = Record<string, unknown>;

interface OptionSourceConfig {
  endpoint: string;
  dependencies?: string[];
}

interface SelectOptionApi {
  value: string | number | boolean;
  label: string;
  serviceId?: number;
}

interface IdentityUserOptionApi {
  userId: string;
  email: string;
  displayName: string | null;
  staffId: number | null;
  isLockedOut: boolean;
  staffIsActive: boolean | null;
}

const optionSources: Record<string, OptionSourceConfig> = {
  branches: {
    endpoint: 'selects/branches'
  },
  serviceCategories: {
    endpoint: 'selects/service-categories'
  },
  services: {
    endpoint: 'selects/services',
    dependencies: ['serviceCategoryId']
  },
  serviceQueues: {
    endpoint: 'selects/service-queues',
    dependencies: ['branchId']
  },
  queueServices: {
    endpoint: 'selects/queue-services',
    dependencies: ['branchId', 'queueId']
  },
  staff: {
    endpoint: 'selects/staff'
  },
  identityUsers: {
    endpoint: 'administration/users'
  },
  counters: {
    endpoint: 'selects/counters',
    dependencies: ['branchId']
  },
  totemDevices: {
    endpoint: 'selects/totem-devices',
    dependencies: ['branchId']
  },
  publicDisplayDevices: {
    endpoint: 'selects/public-display-devices',
    dependencies: ['branchId']
  },
  pauseReasons: {
    endpoint: 'selects/pause-reasons'
  },
  ticketPriorities: {
    endpoint: 'selects/ticket-priorities'
  },
  ticketStatuses: {
    endpoint: 'selects/ticket-statuses'
  },
  ticketSources: {
    endpoint: 'selects/ticket-sources'
  }
};

@Injectable({ providedIn: 'root' })
export class MantenedoresService {
  private http = inject(HttpClient);
  private seguridadService = inject(SeguridadService);
  private urlBase = environment.apiURL;

  obtener(endpoint: string, filtros: Registro): Observable<PagedResult<Registro>> {
    return this.http.get<PagedResult<Registro>>(`${this.urlBase}/${endpoint}`, {
      params: this.construirParams(filtros)
    });
  }

  crear(endpoint: string, registro: Registro): Observable<Registro> {
    return this.http.post<Registro>(`${this.urlBase}/${endpoint}`, registro);
  }

  actualizar(endpoint: string, id: string | number, registro: Registro): Observable<Registro> {
    return this.http.put<Registro>(`${this.urlBase}/${endpoint}/${id}`, registro);
  }

  eliminar(endpoint: string, id: string | number): Observable<void> {
    return this.http.delete<void>(`${this.urlBase}/${endpoint}/${id}`);
  }

  obtenerDependenciasOpciones(source: string): string[] {
    return optionSources[source]?.dependencies ?? [];
  }

  obtenerOpciones(source: string, contexto: Registro = {}): Observable<OpcionMantenedor[]> {
    const config = optionSources[source];
    if (!config) {
      return new Observable<OpcionMantenedor[]>(subscriber => {
        subscriber.next([]);
        subscriber.complete();
      });
    }

    if (source === 'identityUsers') {
      return this.obtenerOpcionesUsuariosIdentidad(config);
    }

    if (this.contextoSedeNoPermitida(contexto)) {
      return of([]);
    }

    return this.http.get<SelectOptionApi[]>(`${this.urlBase}/${config.endpoint}`, {
      params: this.construirParamsOpciones(config, contexto)
    }).pipe(
      map(resultado => resultado.map(item => ({
        valor: source === 'queueServices' && item.serviceId ? item.serviceId : item.value,
        etiqueta: item.label
      }))),
      map(opciones => this.filtrarOpcionesPorAcceso(source, contexto, opciones))
    );
  }

  private obtenerOpcionesUsuariosIdentidad(config: OptionSourceConfig): Observable<OpcionMantenedor[]> {
    return this.http.get<PagedResult<IdentityUserOptionApi>>(`${this.urlBase}/${config.endpoint}`, {
      params: this.construirParams({
        page: 1,
        pageSize: 200
      })
    }).pipe(
      map(resultado => resultado.items.map(usuario => ({
        valor: usuario.userId,
        etiqueta: this.etiquetaUsuarioIdentidad(usuario)
      }))),
      catchError(() => of([]))
    );
  }

  private etiquetaUsuarioIdentidad(usuario: IdentityUserOptionApi): string {
    const nombre = usuario.displayName?.trim() || usuario.email;
    const estadoFuncionario = usuario.staffId
      ? usuario.staffIsActive
        ? 'funcionario activo'
        : 'funcionario inactivo'
      : 'sin funcionario';
    const estadoUsuario = usuario.isLockedOut ? 'bloqueado' : 'activo';

    return `${nombre} - ${usuario.email} - ${estadoUsuario}, ${estadoFuncionario}`;
  }

  private construirParamsOpciones(config: OptionSourceConfig, contexto: Registro): HttpParams {
    let params = new HttpParams();

    config.dependencies?.forEach(key => {
      const value = contexto[key];
      if (value === null || value === undefined || value === '') {
        return;
      }

      params = params.set(key, String(value));
    });

    return params;
  }

  private construirParams(filtros: Registro): HttpParams {
    let params = new HttpParams();

    Object.entries(filtros).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') {
        return;
      }

      params = params.set(key, String(value));
    });

    return params;
  }

  private filtrarOpcionesPorAcceso(
    source: string,
    contexto: Registro,
    opciones: OpcionMantenedor[]
  ): OpcionMantenedor[] {
    if (source === 'branches') {
      return this.seguridadService.filtrarOpcionesSede(opciones);
    }

    if (source === 'serviceQueues') {
      return this.seguridadService.filtrarOpcionesFila(opciones, this.normalizarNumero(contexto['branchId']));
    }

    return opciones;
  }

  private contextoSedeNoPermitida(contexto: Registro): boolean {
    const branchId = this.normalizarNumero(contexto['branchId']);
    return Boolean(branchId && !this.seguridadService.sedePermitida(branchId));
  }

  private normalizarNumero(valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }

    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
  }
}
