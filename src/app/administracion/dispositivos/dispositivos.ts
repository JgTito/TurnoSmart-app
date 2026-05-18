import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { DeviceStatusRealtimeDTO } from '../../realtime/realtime';
import { TurnosRealtimeService } from '../../realtime/turnos-realtime.service';
import {
  crearPayloadInstalacionDispositivo,
  crearUrlInstalacionDispositivo
} from '../../seguridad/device-installation-package';
import { SeguridadService } from '../../seguridad/seguridad.service';
import {
  DispositivoAdministradoDTO,
  EstadoConexionDispositivo,
  PaqueteProvisionamientoDispositivoDTO,
  ProvisionarDispositivoRequest,
  SelectOptionDTO,
  TipoDispositivoAdministrado
} from '../dispositivos';
import { DispositivosService } from '../dispositivos.service';
import { crearQrSvg } from './qr-code';

@Component({
  selector: 'app-dispositivos',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, MostrarErrores],
  templateUrl: './dispositivos.html',
  styleUrl: './dispositivos.css'
})
export class Dispositivos implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private dispositivosService = inject(DispositivosService);
  private seguridadService = inject(SeguridadService);
  private turnosRealtimeService = inject(TurnosRealtimeService);
  private subscription = new Subscription();
  private sedesRealtimeActuales = new Set<number>();
  private realtimeRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  dispositivos = signal<DispositivoAdministradoDTO[]>([]);
  sucursales = signal<SelectOptionDTO[]>([]);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargando = signal(false);
  guardando = signal(false);
  cargandoOpciones = signal(false);
  modalProvisionamientoAbierto = signal(false);
  dispositivoRotacion = signal<DispositivoAdministradoDTO | null>(null);
  paqueteProvisionamiento = signal<PaqueteProvisionamientoDispositivoDTO | null>(null);
  textoCopiado = signal<string | null>(null);
  seleccionados = signal<Set<string>>(new Set());
  pagina = signal(1);
  totalCount = signal(0);
  totalPages = signal(0);
  readonly pageSize = 20;

  totalSeleccionados = computed(() => this.seleccionados().size);
  todosPaginaSeleccionados = computed(() =>
    this.dispositivos().length > 0 &&
    this.dispositivos().every(dispositivo => this.seleccionados().has(this.claveSeleccion(dispositivo)))
  );
  estadoRealtime = computed(() => {
    if (this.turnosRealtimeService.reconectando()) {
      return 'Reconectando realtime';
    }

    return this.turnosRealtimeService.conectado()
      ? 'Realtime activo'
      : 'Realtime pendiente';
  });
  claseRealtime = computed(() => this.turnosRealtimeService.conectado()
    ? 'summary-chip summary-chip--realtime'
    : 'summary-chip summary-chip--muted');

  filtrosForm = this.fb.group({
    branchId: [''],
    deviceType: [''],
    connectivityStatus: [''],
    isActive: ['true'],
    search: [''],
    offlineMinutes: [15]
  });

  provisionamientoForm = this.fb.group({
    deviceType: ['TOTEM', [Validators.required]],
    branchId: ['', [Validators.required]],
    code: [''],
    name: ['', [Validators.required, Validators.maxLength(120)]],
    locationDescription: ['', [Validators.maxLength(200)]],
    isActive: [true]
  });

  rotacionForm = this.fb.group({
    reason: ['']
  });

  ngOnInit(): void {
    this.registrarRealtime();
    this.subscription.add(
      this.filtrosForm.controls.branchId.valueChanges.subscribe(() => this.sincronizarRealtime())
    );
    this.cargarSucursales();
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    this.liberarRealtime();
    if (this.realtimeRefreshTimer) {
      clearTimeout(this.realtimeRefreshTimer);
    }
  }

  buscar(): void {
    this.pagina.set(1);
    this.cargarDispositivos();
  }

  limpiar(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosForm.reset({
      branchId,
      deviceType: '',
      connectivityStatus: '',
      isActive: 'true',
      search: '',
      offlineMinutes: 15
    });
    this.buscar();
  }

  alternarSeleccion(dispositivo: DispositivoAdministradoDTO, seleccionado: boolean): void {
    const clave = this.claveSeleccion(dispositivo);
    this.seleccionados.update(actual => {
      const siguiente = new Set(actual);
      if (seleccionado) {
        siguiente.add(clave);
      } else {
        siguiente.delete(clave);
      }

      return siguiente;
    });
  }

  alternarSeleccionPagina(seleccionado: boolean): void {
    this.seleccionados.update(actual => {
      const siguiente = new Set(actual);
      this.dispositivos().forEach(dispositivo => {
        const clave = this.claveSeleccion(dispositivo);
        if (seleccionado) {
          siguiente.add(clave);
        } else {
          siguiente.delete(clave);
        }
      });

      return siguiente;
    });
  }

  estaSeleccionado(dispositivo: DispositivoAdministradoDTO): boolean {
    return this.seleccionados().has(this.claveSeleccion(dispositivo));
  }

  limpiarSeleccion(): void {
    this.seleccionados.set(new Set());
  }

  copiarSeleccion(): void {
    const dispositivos = this.dispositivosSeleccionados();
    if (dispositivos.length === 0) {
      return;
    }

    this.copiarTexto(this.crearCsvDispositivos(dispositivos), 'Inventario seleccionado copiado.');
  }

  exportarSeleccionCsv(): void {
    const dispositivos = this.dispositivosSeleccionados();
    if (dispositivos.length === 0) {
      return;
    }

    const blob = new Blob([this.crearCsvDispositivos(dispositivos)], { type: 'text/csv;charset=utf-8' });
    this.descargarBlob(blob, `dispositivos-${this.fechaActual()}.csv`);
    this.mensaje.set(`${dispositivos.length} dispositivos exportados.`);
  }

  paginaAnterior(): void {
    if (this.pagina() <= 1) {
      return;
    }

    this.pagina.update(valor => valor - 1);
    this.cargarDispositivos();
  }

  paginaSiguiente(): void {
    if (this.pagina() >= this.totalPages()) {
      return;
    }

    this.pagina.update(valor => valor + 1);
    this.cargarDispositivos();
  }

  abrirProvisionamiento(): void {
    this.provisionamientoForm.reset({
      deviceType: 'TOTEM',
      branchId: this.seguridadService.valorSedePredeterminada(),
      code: '',
      name: '',
      locationDescription: '',
      isActive: true
    });
    this.errores.set([]);
    this.mensaje.set(null);
    this.modalProvisionamientoAbierto.set(true);
  }

  cerrarProvisionamiento(): void {
    if (this.guardando()) {
      return;
    }

    this.modalProvisionamientoAbierto.set(false);
  }

  provisionar(): void {
    if (this.provisionamientoForm.invalid || this.guardando()) {
      this.provisionamientoForm.markAllAsTouched();
      return;
    }

    const tipo = this.textoFormulario('deviceType') as TipoDispositivoAdministrado;
    const request = this.crearPayloadProvisionamiento();
    const peticion = tipo === 'PUBLIC_DISPLAY'
      ? this.dispositivosService.provisionarPantalla(request)
      : this.dispositivosService.provisionarTotem(request);

    this.guardando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    peticion.subscribe({
      next: paquete => {
        this.guardando.set(false);
        this.modalProvisionamientoAbierto.set(false);
        this.paqueteProvisionamiento.set(paquete);
        this.mensaje.set('Dispositivo provisionado. Guarda el secreto antes de cerrar el paquete.');
        this.cargarDispositivos();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardando.set(false);
      }
    });
  }

  abrirRotacion(dispositivo: DispositivoAdministradoDTO): void {
    this.dispositivoRotacion.set(dispositivo);
    this.rotacionForm.reset({ reason: '' });
    this.errores.set([]);
    this.mensaje.set(null);
  }

  cerrarRotacion(): void {
    if (this.guardando()) {
      return;
    }

    this.dispositivoRotacion.set(null);
  }

  regenerarSecreto(): void {
    const dispositivo = this.dispositivoRotacion();
    if (!dispositivo || this.guardando()) {
      return;
    }

    const request = {
      reason: this.normalizarTexto(this.rotacionForm.controls.reason.value)
    };
    const peticion = dispositivo.deviceType === 'PUBLIC_DISPLAY'
      ? this.dispositivosService.regenerarSecretoPantalla(dispositivo.deviceId, request)
      : this.dispositivosService.regenerarSecretoTotem(dispositivo.deviceId, request);

    this.guardando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    peticion.subscribe({
      next: paquete => {
        this.guardando.set(false);
        this.dispositivoRotacion.set(null);
        this.paqueteProvisionamiento.set(paquete);
        this.mensaje.set('Secreto regenerado. El valor se muestra solo en este paquete.');
        this.cargarDispositivos();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardando.set(false);
      }
    });
  }

  cerrarPaquete(): void {
    this.paqueteProvisionamiento.set(null);
    this.textoCopiado.set(null);
  }

  copiarSecreto(paquete: PaqueteProvisionamientoDispositivoDTO): void {
    this.copiarTexto(paquete.deviceSecret, 'Secreto copiado.');
  }

  copiarPaquete(paquete: PaqueteProvisionamientoDispositivoDTO): void {
    this.copiarTexto(this.crearTextoPaquete(paquete), 'Paquete copiado.');
  }

  copiarRutaInstalacion(paquete: PaqueteProvisionamientoDispositivoDTO): void {
    this.copiarTexto(this.urlInstalacion(paquete), 'Ruta de instalacion copiada.');
  }

  descargarPaqueteInstalacion(paquete: PaqueteProvisionamientoDispositivoDTO): void {
    const blob = new Blob([this.crearTextoPaquete(paquete)], { type: 'application/json;charset=utf-8' });
    this.descargarBlob(blob, this.nombreArchivoPaquete(paquete));
    this.textoCopiado.set('Paquete de instalacion descargado.');
  }

  qrInstalacionDataUri(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    const svg = crearQrSvg(this.urlQrInstalacion(paquete));
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  urlInstalacion(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    const origin = globalThis.location?.origin ?? '';
    return `${origin}${this.rutaFrontendDispositivo(paquete)}`;
  }

  instruccionesInstalacion(paquete: PaqueteProvisionamientoDispositivoDTO): string[] {
    const ruta = this.urlInstalacion(paquete);
    const tipo = paquete.device.deviceType;

    if (tipo === 'PUBLIC_DISPLAY') {
      return [
        `Abrir ${ruta} en el navegador de la pantalla.`,
        'Usar Escanear QR, Leer imagen QR, importar el paquete JSON o pegar el enlace para autollenar codigo y secreto.',
        'Conectar la pantalla y activar pantalla completa para sala.',
        'Confirmar que el inventario cambie a Online o que registre heartbeat reciente.'
      ];
    }

    return [
      `Abrir ${ruta} en el navegador del totem.`,
      'Usar Escanear QR, Leer imagen QR, importar el paquete JSON o pegar el enlace para autollenar codigo y secreto.',
      'Conectar el totem y probar la emision de un ticket.',
      'Confirmar que el inventario cambie a Online o que registre heartbeat reciente.'
    ];
  }

  tipoDispositivo(tipo: string): string {
    return tipo === 'PUBLIC_DISPLAY' ? 'Pantalla publica' : 'Totem';
  }

  estadoConexion(dispositivo: DispositivoAdministradoDTO): string {
    if (dispositivo.connectivityStatus === 'ONLINE') {
      return 'Online';
    }

    return dispositivo.connectivityStatus === 'WITHOUT_HEARTBEAT'
      ? 'Sin heartbeat'
      : 'Offline';
  }

  claseConexion(dispositivo: DispositivoAdministradoDTO): string {
    if (!dispositivo.isActive) {
      return 'badge';
    }

    return dispositivo.connectivityStatus === 'ONLINE'
      ? 'badge badge--ok'
      : dispositivo.connectivityStatus === 'WITHOUT_HEARTBEAT'
        ? 'badge badge--warning'
        : 'badge badge--danger';
  }

  formatearUltimoHeartbeat(dispositivo: DispositivoAdministradoDTO): string {
    if (!dispositivo.lastHeartbeatAt) {
      return 'Nunca';
    }

    const minutos = dispositivo.minutesSinceHeartbeat;
    if (minutos === null || minutos === undefined) {
      return 'Registrado';
    }

    if (minutos < 1) {
      return 'Hace menos de 1 min';
    }

    if (minutos < 60) {
      return `Hace ${minutos} min`;
    }

    return `Hace ${(minutos / 60).toFixed(1)} h`;
  }

  control(nombre: string): FormControl {
    return this.provisionamientoForm.get(nombre) as FormControl;
  }

  trackDispositivo(_: number, dispositivo: DispositivoAdministradoDTO): string {
    return `${dispositivo.deviceType}-${dispositivo.deviceId}`;
  }

  rutaMantenedorDispositivo(dispositivo: DispositivoAdministradoDTO): string[] {
    return ['/mantenedores', dispositivo.deviceType === 'PUBLIC_DISPLAY' ? 'pantallas' : 'totems'];
  }

  parametrosMantenedorDispositivo(dispositivo: DispositivoAdministradoDTO): Record<string, string | number> {
    return {
      branchId: dispositivo.branchId,
      search: dispositivo.code
    };
  }

  rutaFichaDispositivo(dispositivo: DispositivoAdministradoDTO): string[] {
    return [
      '/administracion/dispositivos',
      dispositivo.deviceType === 'PUBLIC_DISPLAY' ? 'pantallas' : 'totems',
      String(dispositivo.deviceId)
    ];
  }

  rutaAsignacionesDispositivo(dispositivo: DispositivoAdministradoDTO): string[] {
    return this.rutaFichaDispositivo(dispositivo);
  }

  parametrosAsignacionesDispositivo(_: DispositivoAdministradoDTO): Record<string, string> {
    return { tab: 'asignaciones' };
  }

  textoAsignacionesDispositivo(dispositivo: DispositivoAdministradoDTO): string {
    return dispositivo.deviceType === 'PUBLIC_DISPLAY'
      ? 'Configurar filas de pantalla'
      : 'Configurar servicios del totem';
  }

  private cargarSucursales(): void {
    this.cargandoOpciones.set(true);
    this.dispositivosService.obtenerSucursales().subscribe({
      next: sucursales => {
        this.sucursales.set(sucursales);
        this.aplicarSedePredeterminada();
        this.cargandoOpciones.set(false);
        this.sincronizarRealtime();
        this.cargarDispositivos();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  private cargarDispositivos(desdeRealtime = false): void {
    if (!desdeRealtime) {
      this.cargando.set(true);
      this.errores.set([]);
      this.mensaje.set(null);
    }

    this.dispositivosService.obtener({
      page: this.pagina(),
      pageSize: this.pageSize,
      branchId: this.normalizarNumero(this.filtrosForm.controls.branchId.value),
      deviceType: this.normalizarTexto(this.filtrosForm.controls.deviceType.value),
      connectivityStatus: this.normalizarTexto(this.filtrosForm.controls.connectivityStatus.value),
      search: this.normalizarTexto(this.filtrosForm.controls.search.value),
      isActive: this.normalizarBooleano(this.filtrosForm.controls.isActive.value),
      offlineMinutes: this.normalizarNumero(this.filtrosForm.controls.offlineMinutes.value) ?? 15
    }).subscribe({
      next: resultado => {
        this.dispositivos.set(resultado.items);
        this.totalCount.set(resultado.totalCount);
        this.totalPages.set(resultado.totalPages);
        if (desdeRealtime) {
          this.depuracionSeleccionVisible();
          this.mensaje.set('Inventario de dispositivos actualizado por realtime.');
        } else {
          this.limpiarSeleccion();
        }
        this.cargando.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private aplicarSedePredeterminada(): void {
    if (!this.seguridadService.debePreseleccionarSede() || this.filtrosForm.controls.branchId.value) {
      return;
    }

    this.filtrosForm.patchValue({
      branchId: this.seguridadService.valorSedePredeterminada()
    }, { emitEvent: false });
  }

  private crearPayloadProvisionamiento(): ProvisionarDispositivoRequest {
    return {
      branchId: this.normalizarNumero(this.provisionamientoForm.controls.branchId.value) ?? 0,
      code: this.normalizarTexto(this.provisionamientoForm.controls.code.value),
      name: this.textoFormulario('name'),
      locationDescription: this.normalizarTexto(this.provisionamientoForm.controls.locationDescription.value),
      isActive: this.provisionamientoForm.controls.isActive.value === true
    };
  }

  crearTextoPaquete(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    return JSON.stringify({
      sistema: 'TurnoSmart',
      versionPaquete: 1,
      tipo: paquete.device.deviceType,
      sede: paquete.device.branchName,
      branchId: paquete.device.branchId,
      deviceId: paquete.device.deviceId,
      codigo: paquete.device.code,
      secreto: paquete.deviceSecret,
      ruta: this.rutaFrontendDispositivo(paquete),
      urlInstalacion: this.urlInstalacion(paquete),
      endpoint: paquete.loginEndpoint,
      qrPayload: this.crearPayloadQr(paquete),
      qrUrl: this.urlQrInstalacion(paquete),
      instrucciones: this.instruccionesInstalacion(paquete),
      emitido: paquete.issuedAt
    }, null, 2);
  }

  private crearPayloadQr(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    return crearPayloadInstalacionDispositivo({
      deviceType: paquete.device.deviceType,
      branchId: paquete.device.branchId,
      deviceId: paquete.device.deviceId,
      code: paquete.device.code,
      secret: paquete.deviceSecret,
      route: this.rutaFrontendDispositivo(paquete)
    });
  }

  private urlQrInstalacion(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    return crearUrlInstalacionDispositivo(this.urlInstalacion(paquete), this.crearPayloadQr(paquete));
  }

  private rutaFrontendDispositivo(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    return paquete.device.deviceType === 'PUBLIC_DISPLAY'
      ? '/pantalla-publica'
      : '/totem';
  }

  private nombreArchivoPaquete(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    const tipo = paquete.device.deviceType === 'PUBLIC_DISPLAY' ? 'pantalla' : 'totem';
    const codigo = paquete.device.code
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    return `turnosmart-${tipo}-${codigo || paquete.device.deviceId}-${this.fechaActual()}.json`;
  }

  private dispositivosSeleccionados(): DispositivoAdministradoDTO[] {
    const seleccion = this.seleccionados();
    return this.dispositivos().filter(dispositivo => seleccion.has(this.claveSeleccion(dispositivo)));
  }

  private claveSeleccion(dispositivo: DispositivoAdministradoDTO): string {
    return `${dispositivo.deviceType}-${dispositivo.deviceId}`;
  }

  private registrarRealtime(): void {
    this.subscription.add(
      this.turnosRealtimeService.deviceOnline$.subscribe(evento => this.aplicarEventoDispositivoRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.deviceOffline$.subscribe(evento => this.aplicarEventoDispositivoRealtime(evento))
    );
  }

  private aplicarEventoDispositivoRealtime(evento: DeviceStatusRealtimeDTO): void {
    const estado = this.normalizarEstadoConexion(evento.status);
    const indice = this.dispositivos().findIndex(dispositivo =>
      dispositivo.deviceType === evento.deviceType &&
      dispositivo.deviceId === evento.deviceId
    );
    const coincideFiltros = this.eventoCoincideConFiltros(evento, estado);

    if (indice >= 0) {
      this.dispositivos.update(actuales => {
        const siguiente = [...actuales];
        if (coincideFiltros) {
          siguiente[indice] = this.actualizarDispositivoDesdeRealtime(siguiente[indice], evento, estado);
        } else {
          siguiente.splice(indice, 1);
        }

        return siguiente;
      });
      this.programarRefreshRealtime();
      return;
    }

    if (coincideFiltros) {
      this.programarRefreshRealtime();
    }
  }

  private actualizarDispositivoDesdeRealtime(
    dispositivo: DispositivoAdministradoDTO,
    evento: DeviceStatusRealtimeDTO,
    estado: EstadoConexionDispositivo
  ): DispositivoAdministradoDTO {
    return {
      ...dispositivo,
      branchId: evento.branchId,
      code: evento.code,
      name: evento.name,
      lastHeartbeatAt: evento.lastHeartbeatAt,
      minutesSinceHeartbeat: this.calcularMinutosDesde(evento.lastHeartbeatAt),
      isOnline: estado === 'ONLINE',
      connectivityStatus: estado
    };
  }

  private eventoCoincideConFiltros(
    evento: DeviceStatusRealtimeDTO,
    estado: EstadoConexionDispositivo
  ): boolean {
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
    const deviceType = this.normalizarTexto(this.filtrosForm.controls.deviceType.value);
    const connectivityStatus = this.normalizarTexto(this.filtrosForm.controls.connectivityStatus.value);
    const isActive = this.normalizarBooleano(this.filtrosForm.controls.isActive.value);
    const search = this.normalizarTexto(this.filtrosForm.controls.search.value)?.toLocaleLowerCase();

    if (isActive === false) {
      return false;
    }

    if (branchId && branchId !== evento.branchId) {
      return false;
    }

    if (deviceType && deviceType !== evento.deviceType) {
      return false;
    }

    if (connectivityStatus && connectivityStatus !== estado) {
      return false;
    }

    return !search ||
      evento.code.toLocaleLowerCase().includes(search) ||
      evento.name.toLocaleLowerCase().includes(search);
  }

  private programarRefreshRealtime(): void {
    if (this.realtimeRefreshTimer) {
      clearTimeout(this.realtimeRefreshTimer);
    }

    this.realtimeRefreshTimer = setTimeout(() => {
      this.realtimeRefreshTimer = null;
      this.cargarDispositivos(true);
    }, 700);
  }

  private sincronizarRealtime(): void {
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
    const siguientes = new Set(
      (branchId ? [branchId] : this.sucursales().map(sucursal => Number(sucursal.value)))
        .filter(value => Number.isFinite(value) && value > 0)
    );

    for (const actual of this.sedesRealtimeActuales) {
      if (!siguientes.has(actual)) {
        void this.turnosRealtimeService
          .salirSede(actual)
          .catch(error => this.manejarErrorRealtime(error));
      }
    }

    for (const siguiente of siguientes) {
      if (!this.sedesRealtimeActuales.has(siguiente)) {
        void this.turnosRealtimeService
          .unirSede(siguiente)
          .catch(error => this.manejarErrorRealtime(error));
      }
    }

    this.sedesRealtimeActuales = siguientes;
  }

  private liberarRealtime(): void {
    for (const branchId of this.sedesRealtimeActuales) {
      void this.turnosRealtimeService
        .salirSede(branchId)
        .catch(error => this.manejarErrorRealtime(error));
    }

    this.sedesRealtimeActuales.clear();
  }

  private manejarErrorRealtime(error: unknown): void {
    const mensaje = error instanceof Error ? error.message : 'No se pudo conectar con realtime.';
    this.mensaje.set(`Realtime no disponible: ${mensaje}`);
  }

  private normalizarEstadoConexion(status: string): EstadoConexionDispositivo {
    const estado = status.toUpperCase();
    return estado === 'ONLINE' || estado === 'WITHOUT_HEARTBEAT'
      ? estado
      : 'OFFLINE';
  }

  private calcularMinutosDesde(valor: string | null | undefined): number | null {
    if (!valor) {
      return null;
    }

    const fecha = new Date(valor);
    if (!Number.isFinite(fecha.getTime())) {
      return null;
    }

    return Math.max(0, Math.floor((Date.now() - fecha.getTime()) / 60000));
  }

  private depuracionSeleccionVisible(): void {
    const visibles = new Set(this.dispositivos().map(dispositivo => this.claveSeleccion(dispositivo)));
    this.seleccionados.update(actual => {
      const siguiente = new Set<string>();
      actual.forEach(clave => {
        if (visibles.has(clave)) {
          siguiente.add(clave);
        }
      });

      return siguiente;
    });
  }

  private crearCsvDispositivos(dispositivos: DispositivoAdministradoDTO[]): string {
    const encabezados = [
      'tipo',
      'deviceId',
      'codigo',
      'nombre',
      'sede',
      'conexion',
      'ultimoHeartbeat',
      'minutosSinHeartbeat',
      'secreto',
      'activo',
      'ubicacion'
    ];
    const filas = dispositivos.map(dispositivo => [
      this.tipoDispositivo(dispositivo.deviceType),
      dispositivo.deviceId,
      dispositivo.code,
      dispositivo.name,
      dispositivo.branchName,
      this.estadoConexion(dispositivo),
      dispositivo.lastHeartbeatAt ?? '',
      dispositivo.minutesSinceHeartbeat ?? '',
      dispositivo.hasDeviceSecret ? 'Configurado' : 'Pendiente',
      dispositivo.isActive ? 'Activo' : 'Inactivo',
      dispositivo.locationDescription ?? ''
    ]);

    return [
      encabezados.join(';'),
      ...filas.map(fila => fila.map(valor => this.escaparCsv(valor)).join(';'))
    ].join('\n');
  }

  private escaparCsv(valor: unknown): string {
    const texto = String(valor ?? '');
    return `"${texto.replace(/"/g, '""')}"`;
  }

  private descargarBlob(blob: Blob, nombre: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = nombre;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private fechaActual(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private copiarTexto(texto: string, mensaje: string): void {
    const portapapeles = navigator.clipboard;
    if (!portapapeles) {
      this.textoCopiado.set('No se pudo acceder al portapapeles.');
      return;
    }

    portapapeles.writeText(texto)
      .then(() => this.textoCopiado.set(mensaje))
      .catch(() => this.textoCopiado.set('No se pudo copiar automaticamente.'));
  }

  private textoFormulario(nombre: string): string {
    return this.normalizarTexto(this.provisionamientoForm.get(nombre)?.value) ?? '';
  }

  private normalizarTexto(valor: unknown): string | null {
    return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
  }

  private normalizarNumero(valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }

    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
  }

  private normalizarBooleano(valor: unknown): boolean | null {
    if (valor === true || valor === 'true') {
      return true;
    }

    if (valor === false || valor === 'false') {
      return false;
    }

    return null;
  }
}
