import { Routes } from '@angular/router';
import { Layout } from './compartidos/componentes/layout/layout';
import { rolesAtencion, rolesConfiguracion, rolesOperacion, rolesSistema } from './seguridad/seguridad';
import { estaLogueadoGuard } from './seguridad/guards/esta-logueado.guard';
import { noAutenticadoGuard } from './seguridad/guards/no-autenticado.guard';
import { tieneRolGuard } from './seguridad/guards/tiene-rol.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./seguridad/login/login').then(m => m.Login),
    canActivate: [noAutenticadoGuard]
  },
  {
    path: 'sesion-expirada',
    loadComponent: () => import('./errores/pantalla-error/pantalla-error').then(m => m.PantallaError),
    data: { tipoError: 'sesion-expirada' }
  },
  {
    path: '403',
    loadComponent: () => import('./errores/pantalla-error/pantalla-error').then(m => m.PantallaError),
    data: { tipoError: '403' }
  },
  {
    path: 'totem',
    loadComponent: () => import('./operacion/totem/totem').then(m => m.Totem)
  },
  {
    path: 'operacion/totem',
    pathMatch: 'full',
    redirectTo: '/totem'
  },
  {
    path: 'pantalla-publica',
    loadComponent: () => import('./operacion/pantalla-publica/pantalla-publica').then(m => m.PantallaPublica)
  },
  {
    path: 'operacion/pantalla-publica',
    pathMatch: 'full',
    redirectTo: '/pantalla-publica'
  },
  {
    path: '',
    component: Layout,
    canActivate: [estaLogueadoGuard],
    children: [
      {
        path: 'inicio',
        loadComponent: () => import('./inicio/inicio').then(m => m.Inicio)
      },
      {
        path: 'cuenta',
        loadComponent: () => import('./seguridad/cuenta/cuenta').then(m => m.Cuenta)
      },
      {
        path: 'mantenedores/funcionarios',
        pathMatch: 'full',
        redirectTo: '/administracion/funcionarios'
      },
      {
        path: 'mantenedores/funcionarios-sucursal',
        pathMatch: 'full',
        redirectTo: '/administracion/funcionarios'
      },
      {
        path: 'mantenedores/funcionarios-fila',
        pathMatch: 'full',
        redirectTo: '/administracion/funcionarios'
      },
      {
        path: 'mantenedores/:tipo',
        loadComponent: () => import('./mantenedores/indice-mantenedores').then(m => m.IndiceMantenedores),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesConfiguracion }
      },
      {
        path: 'operacion/dashboard',
        loadComponent: () => import('./operacion/dashboard/dashboard').then(m => m.Dashboard),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesOperacion }
      },
      {
        path: 'operacion/observabilidad',
        loadComponent: () => import('./operacion/observabilidad/observabilidad').then(m => m.ObservabilidadOperativa),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesOperacion }
      },
      {
        path: 'operacion/filas',
        loadComponent: () => import('./operacion/filas/filas').then(m => m.ControlFilas),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesOperacion }
      },
      {
        path: 'operacion/reportes',
        loadComponent: () => import('./operacion/reportes/reportes').then(m => m.Reportes),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesOperacion }
      },
      {
        path: 'operacion/atencion',
        loadComponent: () => import('./operacion/atencion/atencion').then(m => m.Atencion),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesAtencion }
      },
      {
        path: 'operacion/tickets',
        loadComponent: () => import('./operacion/tickets/tickets').then(m => m.Tickets),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesAtencion }
      },
      {
        path: 'operacion/auditoria',
        loadComponent: () => import('./operacion/auditoria/auditoria').then(m => m.Auditoria),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesOperacion }
      },
      {
        path: 'administracion/usuarios',
        loadComponent: () => import('./administracion/usuarios/usuarios').then(m => m.Usuarios),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesSistema }
      },
      {
        path: 'administracion/funcionarios',
        loadComponent: () => import('./administracion/funcionarios/funcionarios').then(m => m.Funcionarios),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesConfiguracion }
      },
      {
        path: 'administracion/dispositivos/totems/:deviceId',
        loadComponent: () => import('./administracion/dispositivos/detalle-dispositivo/detalle-dispositivo').then(m => m.DetalleDispositivo),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesConfiguracion, deviceType: 'TOTEM' }
      },
      {
        path: 'administracion/dispositivos/pantallas/:deviceId',
        loadComponent: () => import('./administracion/dispositivos/detalle-dispositivo/detalle-dispositivo').then(m => m.DetalleDispositivo),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesConfiguracion, deviceType: 'PUBLIC_DISPLAY' }
      },
      {
        path: 'administracion/dispositivos',
        loadComponent: () => import('./administracion/dispositivos/dispositivos').then(m => m.Dispositivos),
        canActivate: [tieneRolGuard],
        data: { rolesPermitidos: rolesConfiguracion }
      },
      { path: '', pathMatch: 'full', redirectTo: 'inicio' }
    ]
  },
  {
    path: '404',
    loadComponent: () => import('./errores/pantalla-error/pantalla-error').then(m => m.PantallaError),
    data: { tipoError: '404' }
  },
  { path: '**', redirectTo: '404' }
];
