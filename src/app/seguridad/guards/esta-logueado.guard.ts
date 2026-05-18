import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { SeguridadService } from '../seguridad.service';

export const estaLogueadoGuard: CanActivateFn = () => {
  const router = inject(Router);
  const seguridadService = inject(SeguridadService);
  const sesionExpirada = seguridadService.sesionLocalExpirada();

  if (seguridadService.estaLogueado()) {
    if (seguridadService.requiereContextoSedes()) {
      return seguridadService.cargarPerfilActual().pipe(
        map(() => true),
        catchError(() => of(true))
      );
    }

    return true;
  }

  if (sesionExpirada) {
    seguridadService.logout();
    return router.createUrlTree(['/sesion-expirada']);
  }

  seguridadService.logout();

  return router.createUrlTree(['/login']);
};
