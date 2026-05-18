import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { mantenedoresConfig } from '../../../mantenedores/mantenedores';
import { SaludTecnicaService } from '../../../observabilidad/salud-tecnica.service';
import { rolesAtencion, rolesConfiguracion, rolesOperacion, rolesSistema } from '../../../seguridad/seguridad';
import { SeguridadService } from '../../../seguridad/seguridad.service';

type DropdownNavbar = 'administracion' | 'mantenedores' | 'operacion';
const mantenedoresOcultos = new Set(['funcionarios', 'funcionarios-sucursal', 'funcionarios-fila']);

@Component({
  selector: 'app-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './layout.html',
  styleUrl: './layout.css'
})
export class Layout implements OnInit, OnDestroy {
  private seguridadService = inject(SeguridadService);
  private saludTecnicaService = inject(SaludTecnicaService);
  private router = inject(Router);
  private routerSubscription?: Subscription;

  mantenedores = mantenedoresConfig.filter(mantenedor => !mantenedoresOcultos.has(mantenedor.tipo));
  rutaActual = signal(this.router.url);
  sidebarAbierta = signal(false);
  dropdownAbierto = signal<DropdownNavbar | null>(this.obtenerDropdownDesdeRuta(this.router.url));
  usuario = computed(() => this.seguridadService.usuarioActual());
  nombre = computed(() => this.usuario()?.displayName || this.usuario()?.email || 'Usuario');
  iniciales = computed(() => this.obtenerIniciales(this.nombre()));
  rolPrincipal = computed(() => this.usuario()?.roles?.[0] ?? 'Sin rol');
  tituloPagina = computed(() => this.obtenerTituloPagina(this.rutaActual()));
  subtituloPagina = computed(() => this.obtenerSubtituloPagina(this.rutaActual()));
  puedeVerMantenedores = computed(() => this.seguridadService.tieneAlgunRol(rolesConfiguracion));
  puedeVerOperacion = computed(() => this.seguridadService.tieneAlgunRol(rolesAtencion));
  puedeVerAuditoria = computed(() => this.seguridadService.tieneAlgunRol(rolesOperacion));
  puedeVerDashboard = computed(() => this.seguridadService.tieneAlgunRol(rolesOperacion));
  puedeVerAdministracion = computed(() =>
    this.seguridadService.tieneAlgunRol([...rolesSistema, ...rolesConfiguracion]));
  puedeVerUsuarios = computed(() => this.seguridadService.tieneAlgunRol(rolesSistema));
  puedeVerFuncionarios = computed(() => this.seguridadService.tieneAlgunRol(rolesConfiguracion));
  puedeVerDispositivos = computed(() => this.seguridadService.tieneAlgunRol(rolesConfiguracion));
  saludTecnica = this.saludTecnicaService.snapshot;
  estadoApi = computed(() => this.saludTecnicaService.estadoApi());
  estadoBaseDatos = computed(() => this.saludTecnicaService.estadoBaseDatos());
  etiquetaSaludTecnica = computed(() => {
    const api = this.etiquetaEstadoTecnico(this.estadoApi());
    const bd = this.etiquetaEstadoTecnico(this.estadoBaseDatos());
    return `API ${api} · BD ${bd}`;
  });
  claseSaludTecnica = computed(() => {
    if (this.saludTecnica().error || this.estadoApi() === 'Unhealthy' || this.estadoBaseDatos() === 'Unhealthy') {
      return 'health-pill health-pill--danger';
    }

    if (this.estadoApi() === 'Unknown' || this.estadoBaseDatos() === 'Unknown' || this.estadoApi() === 'Degraded' || this.estadoBaseDatos() === 'Degraded') {
      return 'health-pill health-pill--warning';
    }

    return 'health-pill health-pill--ok';
  });

  ngOnInit(): void {
    this.saludTecnicaService.iniciarMonitoreo();
    this.routerSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(event => {
        const ruta = event.urlAfterRedirects;
        this.rutaActual.set(ruta);
        this.dropdownAbierto.set(this.obtenerDropdownDesdeRuta(ruta));
        this.sidebarAbierta.set(false);
      });
  }

  ngOnDestroy(): void {
    this.saludTecnicaService.detenerMonitoreo();
    this.routerSubscription?.unsubscribe();
  }

  alternarSidebar(): void {
    this.sidebarAbierta.update(valor => !valor);
  }

  cerrarSidebar(): void {
    this.sidebarAbierta.set(false);
  }

  alternarDropdown(dropdown: DropdownNavbar): void {
    this.dropdownAbierto.update(actual => actual === dropdown ? null : dropdown);
  }

  estaDropdownAbierto(dropdown: DropdownNavbar): boolean {
    return this.dropdownAbierto() === dropdown;
  }

  estaDropdownActivo(dropdown: DropdownNavbar): boolean {
    return this.obtenerDropdownDesdeRuta(this.rutaActual()) === dropdown;
  }

  navegar(): void {
    this.sidebarAbierta.set(false);
  }

  cerrarDropdowns(): void {
    this.dropdownAbierto.set(null);
    this.sidebarAbierta.set(false);
  }

  logout(): void {
    this.seguridadService.cerrarSesion().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: () => void this.router.navigate(['/login'])
    });
  }

  refrescarSaludTecnica(): void {
    this.saludTecnicaService.refrescar();
  }

  private etiquetaEstadoTecnico(estado: string): string {
    if (estado === 'Healthy') {
      return 'OK';
    }

    if (estado === 'Degraded') {
      return 'degradada';
    }

    if (estado === 'Unhealthy') {
      return 'caida';
    }

    return 'pendiente';
  }

  private obtenerDropdownDesdeRuta(ruta: string): DropdownNavbar | null {
    if (ruta.startsWith('/mantenedores')) {
      return 'mantenedores';
    }

    if (ruta.startsWith('/operacion') || ruta === '/totem' || ruta === '/pantalla-publica') {
      return 'operacion';
    }

    if (ruta.startsWith('/administracion')) {
      return 'administracion';
    }

    return null;
  }

  private obtenerIniciales(nombre: string): string {
    const partes = nombre
      .split(/\s+/)
      .map(parte => parte.trim())
      .filter(Boolean);

    if (partes.length === 0) {
      return 'US';
    }

    return partes
      .slice(0, 2)
      .map(parte => parte[0])
      .join('')
      .toUpperCase();
  }

  private obtenerTituloPagina(ruta: string): string {
    const rutaLimpia = ruta.split('?')[0];

    if (rutaLimpia === '/inicio' || rutaLimpia === '/') {
      return 'Inicio';
    }

    if (rutaLimpia === '/cuenta') {
      return 'Mi perfil';
    }

    if (rutaLimpia === '/administracion/usuarios') {
      return 'Administracion de usuarios';
    }

    if (rutaLimpia === '/administracion/funcionarios') {
      return 'Administracion de funcionarios';
    }

    if (rutaLimpia === '/administracion/dispositivos') {
      return 'Inventario de dispositivos';
    }

    if (rutaLimpia.startsWith('/administracion/dispositivos/')) {
      return 'Detalle de dispositivo';
    }

    if (rutaLimpia === '/operacion/dashboard') {
      return 'Dashboard operativo';
    }

    if (rutaLimpia === '/operacion/observabilidad') {
      return 'Observabilidad';
    }

    if (rutaLimpia === '/operacion/filas') {
      return 'Control de filas';
    }

    if (rutaLimpia === '/operacion/reportes') {
      return 'Reportes';
    }

    if (rutaLimpia === '/operacion/atencion') {
      return 'Atencion de ventanilla';
    }

    if (rutaLimpia === '/operacion/tickets') {
      return 'Gestion de tickets';
    }

    if (rutaLimpia === '/operacion/auditoria') {
      return 'Auditoria operativa';
    }

    if (rutaLimpia === '/totem') {
      return 'Totem';
    }

    if (rutaLimpia === '/pantalla-publica') {
      return 'Pantalla publica';
    }

    if (rutaLimpia.startsWith('/mantenedores/')) {
      const tipo = rutaLimpia.split('/').at(-1);
      const mantenedor = this.mantenedores.find(item => item.tipo === tipo);
      return mantenedor?.titulo ?? 'Mantenedores';
    }

    return 'TurnoSmart';
  }

  private obtenerSubtituloPagina(ruta: string): string {
    const grupo = this.obtenerDropdownDesdeRuta(ruta);

    if (grupo === 'administracion') {
      return 'Usuarios, funcionarios y dispositivos';
    }

    if (grupo === 'operacion') {
      return 'Atencion, monitoreo y reportes en tiempo real';
    }

    if (grupo === 'mantenedores') {
      return 'Configuracion base para operar tickets y colas';
    }

    if (ruta.startsWith('/cuenta')) {
      return 'Datos de cuenta y seguridad personal';
    }

    return 'Resumen general del sistema';
  }
}
