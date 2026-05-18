import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SeguridadService } from '../seguridad.service';

export const tieneRolGuard: CanActivateFn = route => {
  const router = inject(Router);
  const seguridadService = inject(SeguridadService);
  const rolesPermitidos = route.data['rolesPermitidos'] as readonly string[] | undefined;

  if (!rolesPermitidos?.length || seguridadService.tieneAlgunRol(rolesPermitidos)) {
    return true;
  }

  return router.createUrlTree(['/403']);
};
