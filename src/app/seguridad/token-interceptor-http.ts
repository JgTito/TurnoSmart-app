import { HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { SeguridadService } from './seguridad.service';

export const authInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
) => {
  const seguridadService = inject(SeguridadService);
  const router = inject(Router);
  const token = seguridadService.obtenerToken();

  if (esEndpointAutenticacion(req.url) || esEndpointOperacionDispositivo(req.url)) {
    return next(req);
  }

  const enviar = (tokenActual: string | null) => next(agregarToken(req, tokenActual))
    .pipe(catchError(error => {
      if (error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !esEndpointLogoutCuenta(req.url) &&
        seguridadService.tieneRefreshTokenVigente()) {
        return seguridadService.refrescarSesion()
          .pipe(
            switchMap(respuesta => next(agregarToken(req, respuesta.token))),
            catchError(refreshError => {
              manejarRefreshFallido(refreshError, seguridadService, router);
              return throwError(() => refreshError);
            })
          );
      }

      if (error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !esEndpointLogoutCuenta(req.url) &&
        seguridadService.tieneSesionGuardada()) {
        manejarSesionNoAutorizada(seguridadService, router);
      }

      if (error instanceof HttpErrorResponse &&
        error.status === 403 &&
        seguridadService.tieneSesionGuardada()) {
        redirigirNoAutorizado(router);
      }

      return throwError(() => error);
    }));

  const refreshTokenVigente = seguridadService.tieneRefreshTokenVigente();

  if (!esEndpointLogoutCuenta(req.url) &&
    ((!token && refreshTokenVigente) ||
    (token && seguridadService.tokenExpiraPronto() && refreshTokenVigente))) {
    return seguridadService.refrescarSesion()
      .pipe(
        switchMap(respuesta => enviar(respuesta.token)),
        catchError(error => {
          manejarRefreshFallido(error, seguridadService, router);
          return throwError(() => error);
        })
      );
  }

  if (!esEndpointLogoutCuenta(req.url) &&
    token && seguridadService.tokenExpiraPronto(0) && !refreshTokenVigente) {
    redirigirSesionExpirada(seguridadService, router);
    return throwError(() => new Error('La sesion expiro.'));
  }

  return enviar(token);
};

function agregarToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  if (!token || req.headers.has('Authorization')) {
    return req;
  }

  return req.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`
    }
  });
}

function esEndpointAutenticacion(url: string): boolean {
  const normalizada = url.toLowerCase();
  return normalizada.includes('/auth/login') ||
    normalizada.includes('/auth/register') ||
    normalizada.includes('/auth/refresh-token') ||
    normalizada.includes('/device-auth/');
}

function esEndpointOperacionDispositivo(url: string): boolean {
  const normalizada = url.toLowerCase();
  return normalizada.includes('/totems/available-services') ||
    normalizada.includes('/totem/tickets') ||
    normalizada.includes('/public-displays/last-calls');
}

function esEndpointLogoutCuenta(url: string): boolean {
  return url.toLowerCase().includes('/account/logout');
}

function manejarRefreshFallido(error: unknown, seguridadService: SeguridadService, router: Router): void {
  if (seguridadService.sesionLocalExpirada() || esErrorAutenticacion(error)) {
    manejarSesionNoAutorizada(seguridadService, router);
  }
}

function esErrorAutenticacion(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);
}

function redirigirSesionExpirada(seguridadService: SeguridadService, router: Router): void {
  seguridadService.logout();

  if (router.url !== '/sesion-expirada') {
    void router.navigate(['/sesion-expirada']);
  }
}

function redirigirNoAutorizado(router: Router): void {
  if (router.url !== '/403') {
    void router.navigate(['/403']);
  }
}

function manejarSesionNoAutorizada(seguridadService: SeguridadService, router: Router): void {
  if (seguridadService.sesionLocalExpirada()) {
    redirigirSesionExpirada(seguridadService, router);
    return;
  }

  seguridadService.logout();

  if (router.url !== '/login') {
    void router.navigate(['/login']);
  }
}


