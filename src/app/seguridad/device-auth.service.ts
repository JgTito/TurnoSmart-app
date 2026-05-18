import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal, WritableSignal } from '@angular/core';
import { finalize, map, Observable, of, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { DeviceAuthResponse, DeviceAuthResponseApi, DeviceLoginRequest, TipoDispositivo } from './device-auth';

@Injectable({ providedIn: 'root' })
export class DeviceAuthService {
  private http = inject(HttpClient);
  private urlBase = `${environment.apiURL}/device-auth`;
  private readonly llaveTotem = 'turnosmart-device-totem';
  private readonly llavePantallaPublica = 'turnosmart-device-public-display';

  totemActual = signal<DeviceAuthResponse | null>(this.obtenerSesionGuardada(this.llaveTotem, 'TOTEM'));
  pantallaPublicaActual = signal<DeviceAuthResponse | null>(
    this.obtenerSesionGuardada(this.llavePantallaPublica, 'PUBLIC_DISPLAY')
  );

  loginTotem(request: DeviceLoginRequest): Observable<DeviceAuthResponse> {
    return this.http.post<DeviceAuthResponseApi>(`${this.urlBase}/totem/login`, request)
      .pipe(
        map(respuesta => this.normalizarRespuesta(respuesta, 'TOTEM')),
        tap(respuesta => this.guardarSesion(this.llaveTotem, this.totemActual, respuesta))
      );
  }

  loginPantallaPublica(request: DeviceLoginRequest): Observable<DeviceAuthResponse> {
    return this.http.post<DeviceAuthResponseApi>(`${this.urlBase}/public-display/login`, request)
      .pipe(
        map(respuesta => this.normalizarRespuesta(respuesta, 'PUBLIC_DISPLAY')),
        tap(respuesta => this.guardarSesion(this.llavePantallaPublica, this.pantallaPublicaActual, respuesta))
      );
  }

  obtenerTokenTotem(): string | null {
    return this.obtenerTokenVigente(this.llaveTotem, this.totemActual, 'TOTEM');
  }

  obtenerTokenPantallaPublica(): string | null {
    return this.obtenerTokenVigente(this.llavePantallaPublica, this.pantallaPublicaActual, 'PUBLIC_DISPLAY');
  }

  heartbeatTotem(): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/totem/heartbeat`, null, {
      headers: this.construirAuthorizationHeader(this.obtenerTokenTotem())
    });
  }

  heartbeatPantallaPublica(): Observable<void> {
    return this.http.post<void>(`${this.urlBase}/public-display/heartbeat`, null, {
      headers: this.construirAuthorizationHeader(this.obtenerTokenPantallaPublica())
    });
  }

  logoutTotem(): Observable<void> {
    const token = this.obtenerTokenTotem();
    if (!token) {
      this.limpiarSesion(this.llaveTotem, this.totemActual);
      return of(void 0);
    }

    return this.http.post<void>(`${this.urlBase}/totem/logout`, null, {
      headers: this.construirAuthorizationHeader(token)
    }).pipe(
      finalize(() => this.limpiarSesion(this.llaveTotem, this.totemActual))
    );
  }

  logoutPantallaPublica(): Observable<void> {
    const token = this.obtenerTokenPantallaPublica();
    if (!token) {
      this.limpiarSesion(this.llavePantallaPublica, this.pantallaPublicaActual);
      return of(void 0);
    }

    return this.http.post<void>(`${this.urlBase}/public-display/logout`, null, {
      headers: this.construirAuthorizationHeader(token)
    }).pipe(
      finalize(() => this.limpiarSesion(this.llavePantallaPublica, this.pantallaPublicaActual))
    );
  }

  private guardarSesion(
    key: string,
    estado: WritableSignal<DeviceAuthResponse | null>,
    respuesta: DeviceAuthResponse
  ): void {
    localStorage.setItem(key, JSON.stringify(respuesta));
    estado.set(respuesta);
  }

  private limpiarSesion(
    key: string,
    estado: WritableSignal<DeviceAuthResponse | null>
  ): void {
    localStorage.removeItem(key);
    estado.set(null);
  }

  private obtenerTokenVigente(
    key: string,
    estado: WritableSignal<DeviceAuthResponse | null>,
    tipoEsperado: TipoDispositivo
  ): string | null {
    const sesion = estado() ?? this.obtenerSesionGuardada(key, tipoEsperado);
    if (!sesion) {
      return null;
    }

    const expiracionMs = new Date(sesion.expiresAt).getTime();
    if (!Number.isFinite(expiracionMs) || expiracionMs <= Date.now()) {
      this.limpiarSesion(key, estado);
      return null;
    }

    estado.set(sesion);
    return sesion.token;
  }

  private obtenerSesionGuardada(key: string, tipoEsperado: TipoDispositivo): DeviceAuthResponse | null {
    const valor = localStorage.getItem(key);
    if (!valor || valor === 'undefined' || valor === 'null') {
      return null;
    }

    try {
      return this.normalizarRespuesta(JSON.parse(valor) as DeviceAuthResponseApi, tipoEsperado);
    } catch {
      localStorage.removeItem(key);
      return null;
    }
  }

  private normalizarRespuesta(respuesta: DeviceAuthResponseApi, tipoEsperado: TipoDispositivo): DeviceAuthResponse {
    const deviceType = this.leerString(respuesta, 'deviceType', 'DeviceType') as TipoDispositivo | null;
    const deviceId = this.leerNumber(respuesta, 'deviceId', 'DeviceId');
    const branchId = this.leerNumber(respuesta, 'branchId', 'BranchId');
    const branchName = this.leerString(respuesta, 'branchName', 'BranchName') ?? `Sede ${branchId ?? ''}`.trim();
    const code = this.leerString(respuesta, 'code', 'Code');
    const name = this.leerString(respuesta, 'name', 'Name');
    const token = this.leerString(respuesta, 'token', 'Token');
    const expiresAt = this.leerString(respuesta, 'expiresAt', 'ExpiresAt');

    if (deviceType !== tipoEsperado || !deviceId || !branchId || !code || !name || !token || !expiresAt) {
      throw new Error('La respuesta de autenticacion del dispositivo no es valida.');
    }

    return {
      deviceType,
      deviceId,
      branchId,
      branchName,
      code,
      name,
      token,
      expiresAt
    };
  }

  private leerString(respuesta: DeviceAuthResponseApi, camel: string, pascal: string): string | null {
    const valor = respuesta[camel as keyof DeviceAuthResponseApi] ?? respuesta[pascal as keyof DeviceAuthResponseApi];
    return typeof valor === 'string' && valor !== 'undefined' && valor !== 'null' ? valor : null;
  }

  private leerNumber(respuesta: DeviceAuthResponseApi, camel: string, pascal: string): number | null {
    const valor = respuesta[camel as keyof DeviceAuthResponseApi] ?? respuesta[pascal as keyof DeviceAuthResponseApi];
    return typeof valor === 'number' ? valor : null;
  }

  private construirAuthorizationHeader(token: string | null): Record<string, string> | undefined {
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  }
}
