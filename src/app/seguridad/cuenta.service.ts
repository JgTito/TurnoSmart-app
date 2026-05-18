import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ActualizarMiPerfilRequest,
  CambiarMiPasswordRequest,
  MiPerfilDTO
} from './cuenta';

@Injectable({ providedIn: 'root' })
export class CuentaService {
  private http = inject(HttpClient);
  private urlBase = `${environment.apiURL}/account`;

  obtenerMiPerfil(): Observable<MiPerfilDTO> {
    return this.http.get<MiPerfilDTO>(`${this.urlBase}/me`);
  }

  actualizarMiPerfil(request: ActualizarMiPerfilRequest): Observable<MiPerfilDTO> {
    return this.http.put<MiPerfilDTO>(`${this.urlBase}/me`, request);
  }

  cambiarMiPassword(request: CambiarMiPasswordRequest): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/change-password`, request);
  }
}
