import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, Observable, of, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { limpiarSesionModuloGuardada } from '../operacion/operacion';
import { MiPerfilDTO } from './cuenta';
import {
  CredencialesUsuarioDTO,
  FilaSesionDTO,
  RefreshTokenRequest,
  RespuestaAutenticacionApi,
  RespuestaAutenticacionDTO,
  rolesOperacion,
  rolesTurnoSmart,
  SucursalSesionDTO
} from './seguridad';

type OpcionAcceso = {
  value?: string | number | boolean | null;
  valor?: string | number | boolean | null;
};

@Injectable({ providedIn: 'root' })
export class SeguridadService {
  private http = inject(HttpClient);
  private urlBase = `${environment.apiURL}/Auth`;
  private accountUrlBase = `${environment.apiURL}/account`;
  private readonly llaveToken = 'turnosmart-token';
  private readonly llaveExpiracion = 'turnosmart-token-expiracion';
  private readonly llaveRefreshToken = 'turnosmart-refresh-token';
  private readonly llaveRefreshExpiracion = 'turnosmart-refresh-token-expiracion';
  private readonly llaveUsuario = 'turnosmart-usuario';
  private refreshEnCurso$?: Observable<RespuestaAutenticacionDTO>;

  usuarioActual = signal<RespuestaAutenticacionDTO | null>(this.obtenerUsuarioGuardado());

  login(credenciales: CredencialesUsuarioDTO): Observable<RespuestaAutenticacionDTO> {
    return this.http.post<RespuestaAutenticacionApi>(`${this.urlBase}/login`, credenciales)
      .pipe(
        map(respuesta => this.normalizarRespuestaAutenticacion(respuesta)),
        tap(respuesta => {
          limpiarSesionModuloGuardada();
          this.guardarSesion(respuesta);
        }),
        switchMap(respuesta => this.cargarPerfilActual().pipe(
          map(() => this.usuarioActual() ?? respuesta),
          catchError(() => of(respuesta))
        ))
      );
  }

  refrescarSesion(): Observable<RespuestaAutenticacionDTO> {
    const refreshToken = this.obtenerRefreshToken();
    if (!refreshToken || !this.tieneRefreshTokenVigente()) {
      this.logout();
      return throwError(() => new Error('La sesion expiro.'));
    }

    if (this.refreshEnCurso$) {
      return this.refreshEnCurso$;
    }

    const request: RefreshTokenRequest = { refreshToken };
    this.refreshEnCurso$ = this.http.post<RespuestaAutenticacionApi>(`${this.urlBase}/refresh-token`, request)
      .pipe(
        map(respuesta => this.normalizarRespuestaAutenticacion(respuesta)),
        tap(respuesta => this.guardarSesion(respuesta)),
        catchError(error => {
          return throwError(() => error);
        }),
        finalize(() => this.refreshEnCurso$ = undefined),
        shareReplay(1)
      );

    return this.refreshEnCurso$;
  }

  obtenerToken(): string | null {
    return this.valorLocalStorageValido(this.llaveToken);
  }

  obtenerRefreshToken(): string | null {
    return this.valorLocalStorageValido(this.llaveRefreshToken);
  }

  tieneSesionGuardada(): boolean {
    return Boolean(
      this.obtenerToken() ||
      this.obtenerRefreshToken() ||
      this.obtenerUsuarioGuardado()
    );
  }

  estaLogueado(): boolean {
    const token = this.obtenerToken();
    const expiracion = this.valorLocalStorageValido(this.llaveExpiracion);

    if (!token || !expiracion) {
      return this.tieneRefreshTokenVigente();
    }

    const expiracionMs = new Date(expiracion).getTime();
    if (!Number.isFinite(expiracionMs)) {
      this.logout();
      return false;
    }

    if (expiracionMs <= Date.now()) {
      if (this.tieneRefreshTokenVigente()) {
        return true;
      }

      this.logout();
      return false;
    }

    return true;
  }

  sesionLocalExpirada(): boolean {
    if (!this.tieneSesionGuardada()) {
      return false;
    }

    const expiracionToken = this.valorLocalStorageValido(this.llaveExpiracion);
    const expiracionRefresh = this.valorLocalStorageValido(this.llaveRefreshExpiracion);
    const ahora = new Date();
    const tokenExpirado = Boolean(expiracionToken && new Date(expiracionToken) <= ahora);
    const refreshExpirado = Boolean(expiracionRefresh && new Date(expiracionRefresh) <= ahora);

    return tokenExpirado && refreshExpirado;
  }

  tokenExpiraPronto(margenMilisegundos = 60_000): boolean {
    const expiracion = this.valorLocalStorageValido(this.llaveExpiracion);
    if (!expiracion) {
      return false;
    }

    const expiracionMs = new Date(expiracion).getTime();
    return Number.isFinite(expiracionMs) && expiracionMs - Date.now() <= margenMilisegundos;
  }

  tieneRefreshTokenVigente(): boolean {
    const refreshToken = this.obtenerRefreshToken();
    const expiracion = this.valorLocalStorageValido(this.llaveRefreshExpiracion);
    const expiracionMs = expiracion ? new Date(expiracion).getTime() : Number.NaN;
    return Boolean(refreshToken && expiracion && Number.isFinite(expiracionMs) && expiracionMs > Date.now());
  }

  tieneRol(rol: string): boolean {
    return this.tieneAlgunRol([rol]);
  }

  tieneAlgunRol(rolesPermitidos: readonly string[]): boolean {
    const rolesUsuario = this.usuarioActual()?.roles ?? [];
    return rolesPermitidos.some(rolPermitido =>
      rolesUsuario.some(rolUsuario => rolUsuario.toLowerCase() === rolPermitido.toLowerCase()));
  }

  cargarPerfilActual(): Observable<MiPerfilDTO> {
    return this.http.get<MiPerfilDTO>(`${this.accountUrlBase}/me`).pipe(
      tap(perfil => this.sincronizarPerfil(perfil))
    );
  }

  tieneAccesoGlobalSedes(): boolean {
    return this.tieneRol(rolesTurnoSmart.superAdmin);
  }

  requiereContextoSedes(): boolean {
    const usuario = this.usuarioActual();
    return Boolean(usuario && !this.tieneAccesoGlobalSedes() && !usuario.branchContextLoaded);
  }

  sedesAsignadasActivas(): SucursalSesionDTO[] {
    return (this.usuarioActual()?.branches ?? []).filter(sede => sede.isActive);
  }

  filasAsignadasActivas(branchId?: number | null): FilaSesionDTO[] {
    return (this.usuarioActual()?.queues ?? []).filter(fila =>
      fila.isActive && (!branchId || fila.branchId === branchId));
  }

  sedePredeterminadaId(): number | null {
    const sedes = this.sedesAsignadasActivas();
    return sedes.find(sede => sede.isDefault)?.branchId ?? sedes[0]?.branchId ?? null;
  }

  valorSedePredeterminada(): string {
    const branchId = this.sedePredeterminadaId();
    return branchId ? String(branchId) : '';
  }

  debePreseleccionarSede(): boolean {
    return !this.tieneAccesoGlobalSedes() && Boolean(this.sedePredeterminadaId());
  }

  sedePermitida(branchId: number | null | undefined): boolean {
    const usuario = this.usuarioActual();
    if (!usuario || this.tieneAccesoGlobalSedes()) {
      return true;
    }

    if (!usuario.branchContextLoaded) {
      return true;
    }

    if (!branchId) {
      return false;
    }

    return this.sedesAsignadasActivas().some(sede => sede.branchId === branchId);
  }

  filaPermitida(branchId: number | null | undefined, queueId: number | null | undefined): boolean {
    const usuario = this.usuarioActual();
    if (!usuario || this.tieneAccesoGlobalSedes()) {
      return true;
    }

    if (!usuario.branchContextLoaded) {
      return true;
    }

    if (!branchId) {
      if (this.tieneAlgunRol(rolesOperacion)) {
        return true;
      }

      return Boolean(queueId && this.filasAsignadasActivas().some(fila => fila.queueId === queueId));
    }

    if (!this.sedePermitida(branchId)) {
      return false;
    }

    if (this.tieneAlgunRol(rolesOperacion)) {
      return true;
    }

    if (!queueId) {
      return false;
    }

    return this.filasAsignadasActivas(branchId).some(fila => fila.queueId === queueId);
  }

  filtrarOpcionesSede<T extends OpcionAcceso>(opciones: T[]): T[] {
    if (this.tieneAccesoGlobalSedes()) {
      return opciones;
    }

    return opciones.filter(opcion => this.sedePermitida(this.valorNumericoOpcion(opcion)));
  }

  filtrarOpcionesFila<T extends OpcionAcceso>(opciones: T[], branchId?: number | null): T[] {
    if (this.tieneAccesoGlobalSedes()) {
      return opciones;
    }

    return opciones.filter(opcion => this.filaPermitida(branchId, this.valorNumericoOpcion(opcion)));
  }

  filtrarDestinosPorAcceso<T extends { branchId: number; queueId: number }>(destinos: T[]): T[] {
    if (this.tieneAccesoGlobalSedes()) {
      return destinos;
    }

    return destinos.filter(destino => this.filaPermitida(destino.branchId, destino.queueId));
  }

  cerrarSesion(): Observable<void> {
    const requiereRefresh = (!this.obtenerToken() || this.tokenExpiraPronto()) && this.tieneRefreshTokenVigente();

    if (requiereRefresh) {
      return this.refrescarSesion().pipe(
        switchMap(() => this.revocarSesionActual()),
        catchError(() => {
          this.logout();
          return of(void 0);
        })
      );
    }

    return this.revocarSesionActual();
  }

  logout(): void {
    localStorage.removeItem(this.llaveToken);
    localStorage.removeItem(this.llaveExpiracion);
    localStorage.removeItem(this.llaveRefreshToken);
    localStorage.removeItem(this.llaveRefreshExpiracion);
    localStorage.removeItem(this.llaveUsuario);
    limpiarSesionModuloGuardada();
    this.usuarioActual.set(null);
  }

  sincronizarPerfil(perfil: MiPerfilDTO): void {
    const usuario = this.usuarioActual();
    if (!usuario) {
      return;
    }

    const actualizado: RespuestaAutenticacionDTO = {
      ...usuario,
      userId: perfil.userId,
      email: perfil.email,
      userName: perfil.userName,
      displayName: perfil.displayName ?? perfil.email,
      staffId: perfil.staffId,
      roles: [...perfil.roles],
      branches: perfil.branches.map(sede => ({
        branchId: sede.branchId,
        branchName: sede.branchName,
        isDefault: sede.isDefault,
        isActive: sede.isActive
      })),
      queues: perfil.queues.map(fila => ({
        branchId: fila.branchId,
        branchName: fila.branchName,
        queueId: fila.queueId,
        queueName: fila.queueName,
        canCall: fila.canCall,
        isActive: fila.isActive
      })),
      branchContextLoaded: true
    };

    localStorage.setItem(this.llaveUsuario, JSON.stringify(actualizado));
    this.usuarioActual.set(actualizado);
  }

  private revocarSesionActual(intentarRefresh = true): Observable<void> {
    const refreshToken = this.obtenerRefreshToken();
    if (!refreshToken) {
      this.logout();
      return of(void 0);
    }

    return this.http.post<void>(`${this.accountUrlBase}/logout`, { refreshToken }).pipe(
      catchError(error => {
        if (error instanceof HttpErrorResponse &&
          error.status === 401 &&
          intentarRefresh &&
          this.tieneRefreshTokenVigente()) {
          return this.refrescarSesion().pipe(
            switchMap(() => this.revocarSesionActual(false)),
            catchError(() => of(void 0))
          );
        }

        if (error instanceof HttpErrorResponse && error.status === 404) {
          return of(void 0);
        }

        return of(void 0);
      }),
      finalize(() => this.logout())
    );
  }

  private guardarSesion(respuesta: RespuestaAutenticacionDTO): void {
    const anterior = this.usuarioActual();
    const mismaCuenta = Boolean(
      anterior &&
      ((respuesta.userId && anterior.userId === respuesta.userId) ||
        (!respuesta.userId && respuesta.email && anterior.email === respuesta.email))
    );
    const sesion: RespuestaAutenticacionDTO = {
      ...respuesta,
      branches: respuesta.branchContextLoaded
        ? respuesta.branches
        : mismaCuenta
          ? anterior?.branches ?? []
          : respuesta.branches,
      queues: respuesta.branchContextLoaded
        ? respuesta.queues
        : mismaCuenta
          ? anterior?.queues ?? []
          : respuesta.queues,
      branchContextLoaded: respuesta.branchContextLoaded || Boolean(mismaCuenta && anterior?.branchContextLoaded)
    };

    localStorage.setItem(this.llaveToken, sesion.token);
    localStorage.setItem(this.llaveExpiracion, sesion.expiresAt);
    localStorage.setItem(this.llaveRefreshToken, sesion.refreshToken);
    localStorage.setItem(this.llaveRefreshExpiracion, sesion.refreshTokenExpiresAt);
    localStorage.setItem(this.llaveUsuario, JSON.stringify(sesion));
    this.usuarioActual.set(sesion);
  }

  private obtenerUsuarioGuardado(): RespuestaAutenticacionDTO | null {
    const usuario = this.valorLocalStorageValido(this.llaveUsuario);

    if (!usuario) {
      return null;
    }

    try {
      return this.normalizarRespuestaAutenticacion(JSON.parse(usuario) as RespuestaAutenticacionApi);
    } catch {
      return null;
    }
  }

  private normalizarRespuestaAutenticacion(respuesta: RespuestaAutenticacionApi): RespuestaAutenticacionDTO {
    const token = this.leerString(respuesta, 'token', 'Token');
    const expiresAt = this.leerString(respuesta, 'expiresAt', 'ExpiresAt');
    const refreshToken = this.leerString(respuesta, 'refreshToken', 'RefreshToken');
    const refreshTokenExpiresAt = this.leerString(respuesta, 'refreshTokenExpiresAt', 'RefreshTokenExpiresAt');

    if (!token || !expiresAt || !refreshToken || !refreshTokenExpiresAt) {
      throw new Error('La respuesta de autenticacion no incluyo todos los datos de sesion.');
    }

    return {
      userId: this.leerString(respuesta, 'userId', 'UserId') ?? '',
      email: this.leerString(respuesta, 'email', 'Email') ?? '',
      userName: this.leerString(respuesta, 'userName', 'UserName') ?? '',
      displayName: this.leerString(respuesta, 'displayName', 'DisplayName') ?? '',
      staffId: this.leerNumber(respuesta, 'staffId', 'StaffId'),
      roles: this.leerStringArray(respuesta, 'roles', 'Roles'),
      branches: this.leerSucursales(respuesta),
      queues: this.leerFilas(respuesta),
      branchContextLoaded: this.leerBoolean(respuesta, 'branchContextLoaded', 'BranchContextLoaded') ??
        this.incluyeContextoSedes(respuesta),
      token,
      expiresAt,
      refreshToken,
      refreshTokenExpiresAt
    };
  }

  private leerString(respuesta: RespuestaAutenticacionApi, camel: string, pascal: string): string | null {
    const valor = respuesta[camel] ?? respuesta[pascal];
    return typeof valor === 'string' && valor !== 'undefined' && valor !== 'null' ? valor : null;
  }

  private leerNumber(respuesta: RespuestaAutenticacionApi, camel: string, pascal: string): number | null {
    const valor = respuesta[camel] ?? respuesta[pascal];
    return typeof valor === 'number' ? valor : null;
  }

  private leerStringArray(respuesta: RespuestaAutenticacionApi, camel: string, pascal: string): string[] {
    const valor = respuesta[camel] ?? respuesta[pascal];
    return Array.isArray(valor) ? valor.map(item => String(item)) : [];
  }

  private leerSucursales(respuesta: RespuestaAutenticacionApi): SucursalSesionDTO[] {
    const valor = respuesta['branches'] ?? respuesta['Branches'];
    if (!Array.isArray(valor)) {
      return [];
    }

    return valor
      .map(item => this.normalizarSucursalSesion(item))
      .filter((item): item is SucursalSesionDTO => Boolean(item));
  }

  private leerFilas(respuesta: RespuestaAutenticacionApi): FilaSesionDTO[] {
    const valor = respuesta['queues'] ?? respuesta['Queues'];
    if (!Array.isArray(valor)) {
      return [];
    }

    return valor
      .map(item => this.normalizarFilaSesion(item))
      .filter((item): item is FilaSesionDTO => Boolean(item));
  }

  private normalizarSucursalSesion(item: unknown): SucursalSesionDTO | null {
    if (!item || typeof item !== 'object') {
      return null;
    }

    const record = item as Record<string, unknown>;
    const branchId = this.leerNumberObjeto(record, 'branchId', 'BranchId');
    if (!branchId) {
      return null;
    }

    return {
      branchId,
      branchName: this.leerStringObjeto(record, 'branchName', 'BranchName') ?? 'Sede asignada',
      isDefault: this.leerBooleanObjeto(record, 'isDefault', 'IsDefault') ?? false,
      isActive: this.leerBooleanObjeto(record, 'isActive', 'IsActive') ?? true
    };
  }

  private normalizarFilaSesion(item: unknown): FilaSesionDTO | null {
    if (!item || typeof item !== 'object') {
      return null;
    }

    const record = item as Record<string, unknown>;
    const branchId = this.leerNumberObjeto(record, 'branchId', 'BranchId');
    const queueId = this.leerNumberObjeto(record, 'queueId', 'QueueId');
    if (!branchId || !queueId) {
      return null;
    }

    return {
      branchId,
      branchName: this.leerStringObjeto(record, 'branchName', 'BranchName') ?? 'Sede asignada',
      queueId,
      queueName: this.leerStringObjeto(record, 'queueName', 'QueueName') ?? 'Fila asignada',
      canCall: this.leerBooleanObjeto(record, 'canCall', 'CanCall') ?? true,
      isActive: this.leerBooleanObjeto(record, 'isActive', 'IsActive') ?? true
    };
  }

  private incluyeContextoSedes(respuesta: RespuestaAutenticacionApi): boolean {
    return Array.isArray(respuesta['branches'] ?? respuesta['Branches']) ||
      Array.isArray(respuesta['queues'] ?? respuesta['Queues']);
  }

  private leerBoolean(respuesta: RespuestaAutenticacionApi, camel: string, pascal: string): boolean | null {
    return this.normalizarBooleano(respuesta[camel] ?? respuesta[pascal]);
  }

  private leerStringObjeto(record: Record<string, unknown>, camel: string, pascal: string): string | null {
    const valor = record[camel] ?? record[pascal];
    return typeof valor === 'string' && valor !== 'undefined' && valor !== 'null' ? valor : null;
  }

  private leerNumberObjeto(record: Record<string, unknown>, camel: string, pascal: string): number | null {
    const valor = record[camel] ?? record[pascal];
    return this.normalizarNumero(valor);
  }

  private leerBooleanObjeto(record: Record<string, unknown>, camel: string, pascal: string): boolean | null {
    return this.normalizarBooleano(record[camel] ?? record[pascal]);
  }

  private valorNumericoOpcion(opcion: OpcionAcceso): number | null {
    return this.normalizarNumero(opcion.value ?? opcion.valor);
  }

  private normalizarNumero(valor: unknown): number | null {
    if (typeof valor === 'number') {
      return Number.isFinite(valor) ? valor : null;
    }

    if (typeof valor === 'string' && valor.trim()) {
      const numero = Number(valor);
      return Number.isFinite(numero) ? numero : null;
    }

    return null;
  }

  private normalizarBooleano(valor: unknown): boolean | null {
    if (typeof valor === 'boolean') {
      return valor;
    }

    if (typeof valor === 'string') {
      const texto = valor.toLowerCase();
      if (texto === 'true') {
        return true;
      }
      if (texto === 'false') {
        return false;
      }
    }

    return null;
  }

  private valorLocalStorageValido(key: string): string | null {
    const valor = localStorage.getItem(key);
    if (!valor || valor === 'undefined' || valor === 'null') {
      return null;
    }

    return valor;
  }
}
