import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { rolesAtencion, rolesConfiguracion, rolesOperacion, rolesSistema } from '../seguridad/seguridad';
import { SeguridadService } from '../seguridad/seguridad.service';

type AccesoRapido = {
  titulo: string;
  descripcion: string;
  ruta: string;
  etiqueta: string;
  tipo: 'primary' | 'standard';
  visible: boolean;
};

@Component({
  selector: 'app-inicio',
  imports: [RouterLink],
  templateUrl: './inicio.html',
  styleUrl: './inicio.css'
})
export class Inicio {
  private seguridadService = inject(SeguridadService);

  usuario = computed(() => this.seguridadService.usuarioActual());
  roles = computed(() => this.usuario()?.roles ?? []);
  nombre = computed(() => this.usuario()?.displayName || this.usuario()?.userName || this.usuario()?.email || 'Usuario');
  nombreCorto = computed(() => this.nombre().split(/\s+/).filter(Boolean)[0] ?? this.nombre());
  saludo = computed(() => {
    const hora = new Date().getHours();

    if (hora < 12) {
      return 'Buenos dias';
    }

    if (hora < 20) {
      return 'Buenas tardes';
    }

    return 'Buenas noches';
  });
  sedesActivas = computed(() => (this.usuario()?.branches ?? []).filter(sede => sede.isActive));
  filasActivas = computed(() => (this.usuario()?.queues ?? []).filter(fila => fila.isActive));
  sedePrincipal = computed(() =>
    this.sedesActivas().find(sede => sede.isDefault)?.branchName ??
    this.sedesActivas()[0]?.branchName ??
    'Sin sede asignada');
  resumenRoles = computed(() => this.roles().join(', ') || 'Sin roles asignados');
  perfilOperativo = computed(() => {
    const usuario = this.usuario();
    if (!usuario?.staffId) {
      return 'Sin funcionario vinculado';
    }

    const sede = usuario.branches.find(item => item.isDefault && item.isActive) ??
      usuario.branches.find(item => item.isActive);

    return sede
      ? `Funcionario operativo en ${sede.branchName}`
      : 'Funcionario vinculado';
  });
  contextoSesion = computed(() => [
    {
      etiqueta: 'Sede principal',
      valor: this.sedePrincipal(),
      detalle: this.sedesActivas().length > 1
        ? `${this.sedesActivas().length} sedes activas`
        : 'Contexto operativo'
    },
    {
      etiqueta: 'Filas asignadas',
      valor: String(this.filasActivas().length),
      detalle: this.filasActivas().length === 1 ? 'Fila habilitada' : 'Filas habilitadas'
    },
    {
      etiqueta: 'Perfil',
      valor: this.usuario()?.staffId ? 'Funcionario vinculado' : 'Solo cuenta de sistema',
      detalle: this.resumenRoles()
    }
  ]);
  accesosRapidos = computed<AccesoRapido[]>(() => [
    {
      titulo: 'Consola de ventanilla',
      descripcion: 'Abrir sesion de modulo, llamar tickets y registrar atencion.',
      ruta: '/operacion/atencion',
      etiqueta: 'Atender ahora',
      tipo: 'primary' as const,
      visible: this.tieneAcceso(rolesAtencion)
    },
    {
      titulo: 'Gestion de tickets',
      descripcion: 'Buscar tickets, revisar estado, transferir o cerrar casos.',
      ruta: '/operacion/tickets',
      etiqueta: 'Ver tickets',
      tipo: 'standard' as const,
      visible: this.tieneAcceso(rolesAtencion)
    },
    {
      titulo: 'Dashboard operativo',
      descripcion: 'Monitorear emision, tiempos promedio, resultados y productividad.',
      ruta: '/operacion/dashboard',
      etiqueta: 'Ver dashboard',
      tipo: 'standard' as const,
      visible: this.tieneAcceso(rolesOperacion)
    },
    {
      titulo: 'Control de filas',
      descripcion: 'Supervisar pausas, reanudaciones y estado de colas por sede.',
      ruta: '/operacion/filas',
      etiqueta: 'Supervisar filas',
      tipo: 'standard' as const,
      visible: this.tieneAcceso(rolesOperacion)
    },
    {
      titulo: 'Administracion',
      descripcion: 'Gestionar usuarios, funcionarios, sedes y dispositivos operativos.',
      ruta: this.tieneAcceso(rolesSistema) ? '/administracion/usuarios' : '/administracion/funcionarios',
      etiqueta: 'Administrar',
      tipo: 'standard' as const,
      visible: this.tieneAcceso([...rolesSistema, ...rolesConfiguracion])
    },
    {
      titulo: 'Observabilidad',
      descripcion: 'Revisar salud operacional, sesiones abiertas y posibles atascos.',
      ruta: '/operacion/observabilidad',
      etiqueta: 'Revisar estado',
      tipo: 'standard' as const,
      visible: this.tieneAcceso(rolesOperacion)
    }
  ].filter(acceso => acceso.visible));
  focoPrincipal = computed<AccesoRapido | undefined>(() => this.accesosRapidos()[0]);
  estadoAsignacion = computed(() => {
    if (!this.usuario()?.staffId) {
      return 'Tu cuenta no tiene funcionario operativo vinculado.';
    }

    if (this.sedesActivas().length === 0) {
      return 'No tienes sedes activas asignadas.';
    }

    if (this.filasActivas().length === 0) {
      return 'Tienes sede asignada, pero aun no tienes filas activas.';
    }

    return 'Tu acceso operativo esta listo para trabajar.';
  });
  actualizacion = computed(() =>
    new Intl.DateTimeFormat('es-CL', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date()));

  private tieneAcceso(rolesPermitidos: readonly string[]): boolean {
    return this.seguridadService.tieneAlgunRol(rolesPermitidos);
  }
}
