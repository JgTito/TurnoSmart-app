import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SeguridadService } from '../seguridad.service';

export const noAutenticadoGuard: CanActivateFn = () => {
  const router = inject(Router);
  const seguridadService = inject(SeguridadService);

  if (!seguridadService.estaLogueado()) {
    return true;
  }

  return router.createUrlTree(['/inicio']);
};
