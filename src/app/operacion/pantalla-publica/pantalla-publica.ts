import { DatePipe } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { TicketCalledRealtimeDTO } from '../../realtime/realtime';
import { TurnosRealtimeService } from '../../realtime/turnos-realtime.service';
import {
  CredencialesInstalacionDispositivo,
  leerCredencialesInstalacionActual,
  leerCredencialesInstalacionDispositivo,
  PARAMETRO_INSTALACION_DISPOSITIVO,
  tipoDispositivoCoincide
} from '../../seguridad/device-installation-package';
import { DeviceQrReaderService } from '../../seguridad/device-qr-reader.service';
import { DeviceAuthResponse } from '../../seguridad/device-auth';
import { DeviceAuthService } from '../../seguridad/device-auth.service';
import { DeviceOfflineEventsService } from '../device-offline-events.service';
import { RegisterOperationalEventRequest, UltimoLlamadoPantallaDTO } from '../operacion';
import { OperacionService } from '../operacion.service';

type EstadoConexionDispositivo = 'online' | 'degraded' | 'offline' | 'retrying';

@Component({
  selector: 'app-pantalla-publica',
  imports: [DatePipe, ReactiveFormsModule, MostrarErrores],
  templateUrl: './pantalla-publica.html',
  styleUrl: './pantalla-publica.css'
})
export class PantallaPublica implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private turnosRealtimeService = inject(TurnosRealtimeService);
  private deviceAuthService = inject(DeviceAuthService);
  private deviceQrReaderService = inject(DeviceQrReaderService);
  private deviceOfflineEventsService = inject(DeviceOfflineEventsService);
  private subscription = new Subscription();
  private pantallaRealtimeActual: { branchId: number; displayId: number } | null = null;
  private readonly manejarCambioPantallaCompleta = () => this.sincronizarEstadoPantallaCompleta();
  private readonly llaveEventosPendientes = 'turnosmart-public-display-offline-events';
  private readonly manejarOnline = () => this.manejarNavegadorOnline();
  private readonly manejarOffline = () => this.manejarNavegadorOffline();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private qrScanTimer: ReturnType<typeof setTimeout> | null = null;
  private qrStream: MediaStream | null = null;
  private fallosConexion = 0;

  @ViewChild('areaClientes') private areaClientes?: ElementRef<HTMLElement>;
  @ViewChild('qrVideoPantalla') private qrVideo?: ElementRef<HTMLVideoElement>;

  sesionDispositivo = this.deviceAuthService.pantallaPublicaActual;
  llamados = signal<UltimoLlamadoPantallaDTO[]>([]);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargandoLlamados = signal(false);
  autenticandoDispositivo = signal(false);
  qrSoportado = signal(this.deviceQrReaderService.estaSoportado());
  lectorQrActivo = signal(false);
  leyendoQr = signal(false);
  mensajeQr = signal<string | null>(null);
  sonidoHabilitado = signal(false);
  pantallaCompletaActiva = signal(false);
  panelDispositivoAbierto = signal(false);
  estadoConexionDispositivo = signal<EstadoConexionDispositivo>(
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online'
  );
  detalleConexionDispositivo = signal('Conexion operativa con TurnoSmart.');
  realtimeDegradado = signal(false);
  detalleRealtime = signal('Tiempo real conectado.');
  ultimoHeartbeatAt = signal<Date | null>(null);
  proximoReintentoAt = signal<Date | null>(null);
  pagina = signal(1);
  totalCount = signal(0);
  totalPages = signal(0);
  readonly pageSize = 12;
  private audioContext: AudioContext | null = null;

  llamadoActual = computed(() => this.llamados()[0] ?? null);
  tituloPantalla = computed(() => this.sesionDispositivo()?.name ?? 'Pantalla de sala');
  subtituloPantalla = computed(() => {
    const sesion = this.sesionDispositivo();
    return sesion ? sesion.branchName : 'Conecta un dispositivo para mostrar llamados';
  });
  estadoConexion = computed(() => {
    if (!this.sesionDispositivo()) {
      return 'Sin autenticar';
    }

    return this.etiquetaConexionDispositivo();
  });
  pantallaOperativa = computed(() => {
    const sesion = this.sesionDispositivo();
    return this.estadoConexionDispositivo() === 'online' &&
      Boolean(sesion) &&
      this.sesionVigente(sesion);
  });
  pantallaDegradada = computed(() =>
    Boolean(this.sesionDispositivo()) && this.estadoConexionDispositivo() !== 'online'
  );
  avisoRealtimeVisible = computed(() =>
    Boolean(this.sesionDispositivo()) && this.realtimeDegradado() && this.estadoConexionDispositivo() === 'online'
  );
  mensajeEsNuevoLlamado = computed(() => this.mensaje()?.toLowerCase().includes('nuevo llamado') ?? false);

  dispositivoForm = this.fb.group({
    code: ['', [Validators.required, Validators.maxLength(40)]],
    secret: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(200)]]
  });

  ngOnInit(): void {
    this.obtenerDocumento()?.addEventListener('fullscreenchange', this.manejarCambioPantallaCompleta);
    window.addEventListener('online', this.manejarOnline);
    window.addEventListener('offline', this.manejarOffline);
    this.inicializarConectividad();
    this.autocompletarInstalacionDesdeUrl();

    this.subscription.add(
      this.turnosRealtimeService.publicDisplayTicketCalled$.subscribe(evento => this.aplicarLlamadoRealtime(evento))
    );

    const sesion = this.sesionDispositivo();
    if (sesion) {
      this.aplicarSesionDispositivo(sesion, false);
    }
  }

  ngOnDestroy(): void {
    this.obtenerDocumento()?.removeEventListener('fullscreenchange', this.manejarCambioPantallaCompleta);
    window.removeEventListener('online', this.manejarOnline);
    window.removeEventListener('offline', this.manejarOffline);
    this.liberarPantallaRealtimeActual();
    this.detenerLectorQr();
    this.detenerReintento();
    this.detenerHeartbeat();
    this.subscription.unsubscribe();
  }

  loginDispositivo(): void {
    if (this.dispositivoForm.invalid || this.autenticandoDispositivo()) {
      this.dispositivoForm.markAllAsTouched();
      return;
    }

    void this.activarSonido(false);
    this.autenticandoDispositivo.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.deviceAuthService.loginPantallaPublica({
      code: this.normalizarTexto(this.dispositivoForm.controls.code.value) ?? '',
      secret: this.normalizarTexto(this.dispositivoForm.controls.secret.value) ?? ''
    }).subscribe({
      next: sesion => {
        this.aplicarSesionDispositivo(sesion, true);
        this.dispositivoForm.controls.secret.setValue('');
        this.autenticandoDispositivo.set(false);
      },
      error: error => {
        this.errores.set(this.extraerErroresAutenticacion(error));
        this.autenticandoDispositivo.set(false);
      }
    });
  }

  cargarPaqueteInstalacion(texto: string): void {
    this.aplicarTextoInstalacion(texto, 'Paquete cargado. Revisa los datos y conecta la pantalla.');
  }

  private aplicarTextoInstalacion(texto: string, mensajeExito: string): void {
    const credenciales = leerCredencialesInstalacionDispositivo(texto);
    if (!credenciales) {
      this.errores.set(['No pudimos leer el paquete. Pega el JSON descargado, el payload del QR o el enlace de instalacion.']);
      return;
    }

    if (this.aplicarCredencialesInstalacion(credenciales)) {
      this.mensaje.set(mensajeExito);
    }
  }

  async importarPaqueteInstalacion(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) {
      return;
    }

    try {
      this.cargarPaqueteInstalacion(await archivo.text());
    } catch {
      this.errores.set(['No pudimos leer el archivo de instalacion. Verifica que sea el paquete JSON descargado.']);
    } finally {
      input.value = '';
    }
  }

  async importarQrInstalacion(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) {
      return;
    }

    if (!this.qrSoportado()) {
      this.errores.set(['Este navegador no puede leer imagenes QR automaticamente. Pega el paquete, el enlace o importa el JSON.']);
      input.value = '';
      return;
    }

    this.leyendoQr.set(true);
    this.mensajeQr.set('Leyendo imagen del QR...');
    this.errores.set([]);

    try {
      const textoQr = await this.deviceQrReaderService.leerDesdeArchivo(archivo);
      if (!textoQr) {
        this.errores.set(['No encontramos un QR valido en la imagen. Usa una foto clara del codigo o pega el paquete manualmente.']);
        return;
      }

      this.aplicarTextoInstalacion(textoQr, 'QR leido desde imagen. Revisa los datos y conecta la pantalla.');
    } catch (error) {
      this.errores.set([this.detalleError(error)]);
    } finally {
      this.leyendoQr.set(false);
      this.mensajeQr.set(null);
      input.value = '';
    }
  }

  async iniciarLectorQr(): Promise<void> {
    if (!this.qrSoportado()) {
      this.errores.set(['Este navegador no permite leer QR con camara. Usa el paquete JSON, el enlace o una imagen del QR.']);
      return;
    }

    this.detenerLectorQr();
    this.lectorQrActivo.set(true);
    this.leyendoQr.set(true);
    this.mensajeQr.set('Solicitando permiso de camara...');
    this.errores.set([]);

    await this.esperarRender();
    const video = this.qrVideo?.nativeElement;
    if (!video) {
      this.leyendoQr.set(false);
      this.errores.set(['No pudimos preparar el lector QR. Intenta nuevamente.']);
      return;
    }

    try {
      this.qrStream = await this.deviceQrReaderService.iniciarCamara(video);
      this.mensajeQr.set('Apunta la camara al QR del paquete de instalacion.');
      this.programarLecturaQr();
    } catch (error) {
      this.detenerLectorQr();
      this.errores.set([this.detalleError(error)]);
    }
  }

  detenerLectorQr(): void {
    if (this.qrScanTimer) {
      clearTimeout(this.qrScanTimer);
      this.qrScanTimer = null;
    }

    this.deviceQrReaderService.detenerCamara(this.qrStream);
    this.qrStream = null;
    this.lectorQrActivo.set(false);
    this.leyendoQr.set(false);
    this.mensajeQr.set(null);
  }

  private programarLecturaQr(): void {
    if (!this.lectorQrActivo()) {
      return;
    }

    this.qrScanTimer = setTimeout(async () => {
      if (!this.lectorQrActivo() || !this.qrVideo?.nativeElement) {
        return;
      }

      try {
        const textoQr = await this.deviceQrReaderService.leerDesdeVideo(this.qrVideo.nativeElement);
        if (textoQr) {
          this.aplicarTextoInstalacion(textoQr, 'QR leido. Revisa los datos y conecta la pantalla.');
          this.detenerLectorQr();
          return;
        }
      } catch (error) {
        this.errores.set([this.detalleError(error)]);
        this.detenerLectorQr();
        return;
      }

      this.programarLecturaQr();
    }, 450);
  }

  private esperarRender(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve));
  }

  cerrarSesionDispositivo(): void {
    this.liberarPantallaRealtimeActual();
    this.detenerHeartbeat();
    this.detenerReintento();
    void this.turnosRealtimeService.detenerPantallaPublica();
    this.deviceAuthService.logoutPantallaPublica().subscribe({ error: () => undefined });
    this.panelDispositivoAbierto.set(false);
    this.llamados.set([]);
    this.totalCount.set(0);
    this.totalPages.set(0);
    this.pagina.set(1);
    this.realtimeDegradado.set(false);
    this.detalleRealtime.set('Tiempo real conectado.');
    this.estadoConexionDispositivo.set(this.navegadorOffline() ? 'offline' : 'online');
    this.detalleConexionDispositivo.set(this.navegadorOffline() ? 'El equipo no tiene conexion de red.' : 'Conexion operativa con TurnoSmart.');
    this.mensaje.set('Pantalla desconectada.');
  }

  buscar(): void {
    if (!this.sesionDispositivo() || !this.deviceAuthService.obtenerTokenPantallaPublica()) {
      this.errores.set(['Conecta la pantalla antes de consultar llamados.']);
      return;
    }

    if (!this.pantallaOperativa()) {
      this.mensaje.set('La pantalla esta sin conexion operativa. Mostraremos el ultimo estado disponible mientras reintentamos.');
      this.reintentarConexion();
      return;
    }

    void this.activarSonido(false);
    this.pagina.set(1);
    this.cargarLlamados({ sonarSiHayNuevo: true });
  }

  limpiar(): void {
    this.llamados.set([]);
    this.totalCount.set(0);
    this.totalPages.set(0);
    this.pagina.set(1);
    this.mensaje.set(null);
  }

  alternarPanelDispositivo(): void {
    this.panelDispositivoAbierto.update(valor => !valor);
  }

  actualizar(): void {
    if (!this.sesionDispositivo() || !this.deviceAuthService.obtenerTokenPantallaPublica()) {
      return;
    }

    if (!this.pantallaOperativa()) {
      this.reintentarConexion();
      return;
    }

    void this.activarSonido(false);
    this.cargarLlamados({ sonarSiHayNuevo: true });
  }

  reintentarConexion(): void {
    this.detenerReintento();
    this.enviarHeartbeat(true);
  }

  etiquetaConexionDispositivo(): string {
    return this.estadoConexionDispositivo() === 'online'
      ? 'Conectada'
      : this.estadoConexionDispositivo() === 'retrying'
        ? 'Reintentando'
        : this.estadoConexionDispositivo() === 'degraded'
          ? 'Conexion inestable'
          : 'Sin conexion';
  }

  claseConexionDispositivo(): string {
    return this.estadoConexionDispositivo() === 'online'
      ? 'status status-ok'
      : this.estadoConexionDispositivo() === 'retrying'
        ? 'status status-warning'
        : this.estadoConexionDispositivo() === 'degraded'
          ? 'status status-warning'
          : 'status status-danger';
  }

  textoReintentoConexion(): string {
    if (this.estadoConexionDispositivo() === 'online') {
      return this.ultimoHeartbeatAt()
        ? `Ultima sincronizacion ${this.ultimoHeartbeatAt()!.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
        : 'Conexion verificada.';
    }

    return this.proximoReintentoAt()
      ? `Proximo reintento automatico ${this.proximoReintentoAt()!.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
      : 'Reintentando automaticamente.';
  }

  async alternarPantallaCompleta(): Promise<void> {
    const documento = this.obtenerDocumento();
    const area = this.areaClientes?.nativeElement;
    if (!documento || !area) {
      return;
    }

    try {
      if (documento.fullscreenElement) {
        await documento.exitFullscreen();
      } else {
        this.panelDispositivoAbierto.set(false);
        await area.requestFullscreen();
      }
      this.sincronizarEstadoPantallaCompleta();
    } catch {
      this.errores.set(['No se pudo activar pantalla completa. Revisa los permisos del navegador.']);
    }
  }

  async activarSonido(reproducirConfirmacion = true): Promise<void> {
    const contexto = this.obtenerAudioContext();
    if (!contexto) {
      return;
    }

    try {
      if (contexto.state === 'suspended') {
        await contexto.resume();
      }

      this.sonidoHabilitado.set(contexto.state === 'running');

      if (reproducirConfirmacion && this.sonidoHabilitado()) {
        this.reproducirSonidoActualizacion();
      }
    } catch {
      this.sonidoHabilitado.set(false);
    }
  }

  paginaAnterior(): void {
    if (this.pagina() <= 1) {
      return;
    }

    if (!this.pantallaOperativa()) {
      this.reintentarConexion();
      return;
    }

    this.pagina.update(valor => valor - 1);
    this.cargarLlamados();
  }

  paginaSiguiente(): void {
    if (this.pagina() >= this.totalPages()) {
      return;
    }

    if (!this.pantallaOperativa()) {
      this.reintentarConexion();
      return;
    }

    this.pagina.update(valor => valor + 1);
    this.cargarLlamados();
  }

  etiquetaTipoLlamado(tipo: string): string {
    return tipo === 'RECALL' ? 'Rellamado' : 'Llamado';
  }

  dispositivoControl(nombre: string): FormControl {
    return this.dispositivoForm.get(nombre) as FormControl;
  }

  private autocompletarInstalacionDesdeUrl(): void {
    const credenciales = leerCredencialesInstalacionActual();
    if (!credenciales) {
      return;
    }

    this.aplicarCredencialesInstalacion(credenciales);
    this.limpiarPayloadUrlInstalacion();
  }

  private aplicarCredencialesInstalacion(credenciales: CredencialesInstalacionDispositivo): boolean {
    if (!tipoDispositivoCoincide(credenciales, 'PUBLIC_DISPLAY')) {
      this.errores.set(['El paquete corresponde a un totem. Abre la ruta /totem para instalarlo.']);
      return false;
    }

    this.dispositivoForm.patchValue({
      code: credenciales.code,
      secret: credenciales.secret
    });
    this.dispositivoForm.markAsDirty();
    this.errores.set([]);
    this.mensaje.set('Paquete cargado. Revisa los datos y conecta la pantalla.');
    return true;
  }

  private limpiarPayloadUrlInstalacion(): void {
    const location = globalThis.location;
    if (!location?.hash.includes(PARAMETRO_INSTALACION_DISPOSITIVO)) {
      return;
    }

    globalThis.history?.replaceState(null, '', `${location.pathname}${location.search}`);
  }

  private aplicarSesionDispositivo(sesion: DeviceAuthResponse, mostrarMensaje: boolean): void {
    this.llamados.set([]);
    this.totalCount.set(0);
    this.totalPages.set(0);
    this.pagina.set(1);
    this.fallosConexion = 0;
    this.realtimeDegradado.set(false);
    this.detalleRealtime.set('Tiempo real conectado.');
    this.estadoConexionDispositivo.set(this.navegadorOffline() ? 'offline' : 'online');
    this.detalleConexionDispositivo.set(this.navegadorOffline()
      ? 'El equipo no tiene conexion de red. La pantalla mostrara el ultimo llamado disponible.'
      : 'Conexion operativa con TurnoSmart.');

    if (mostrarMensaje) {
      this.mensaje.set(`Pantalla ${sesion.name} autenticada.`);
    }

    this.sincronizarRealtimePantalla(sesion.branchId, sesion.deviceId);
    this.cargarLlamados();
    this.iniciarHeartbeat();
  }

  private iniciarHeartbeat(): void {
    this.detenerHeartbeat();
    this.enviarHeartbeat();
    this.heartbeatTimer = setInterval(() => this.enviarHeartbeat(), 60_000);
  }

  private detenerHeartbeat(): void {
    if (!this.heartbeatTimer) {
      return;
    }

    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private detenerReintento(): void {
    if (!this.retryTimer) {
      this.proximoReintentoAt.set(null);
      return;
    }

    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.proximoReintentoAt.set(null);
  }

  private enviarHeartbeat(manual = false): void {
    if (!this.sesionDispositivo() || !this.deviceAuthService.obtenerTokenPantallaPublica()) {
      this.detenerHeartbeat();
      return;
    }

    if (this.navegadorOffline()) {
      this.marcarConexionFallida(
        'PUBLIC_DISPLAY_BROWSER_OFFLINE',
        'WARNING',
        'El equipo no tiene conexion de red. La pantalla conserva el ultimo llamado visible.',
        'navigator.onLine=false'
      );
      this.programarReintento();
      return;
    }

    if (this.estadoConexionDispositivo() !== 'online') {
      this.estadoConexionDispositivo.set('retrying');
      this.detalleConexionDispositivo.set('Reintentando conexion con TurnoSmart...');
    }

    this.deviceAuthService.heartbeatPantallaPublica().subscribe({
      next: () => {
        this.marcarConexionOperativa(manual ? 'Conexion restablecida. La pantalla vuelve a sincronizar llamados.' : null);
        this.deviceOfflineEventsService.enviarPendientes(
          this.llaveEventosPendientes,
          this.deviceAuthService.obtenerTokenPantallaPublica()
        );
        const sesion = this.sesionDispositivo();
        if (sesion) {
          this.sincronizarRealtimePantalla(sesion.branchId, sesion.deviceId);
        }
        if (manual) {
          this.cargarLlamados({ sonarSiHayNuevo: true });
        }
      },
      error: error => {
        this.marcarConexionFallida(
          'PUBLIC_DISPLAY_HEARTBEAT_FAILED',
          'WARNING',
          'No pudimos confirmar conexion con la API. Se mantiene el ultimo estado disponible.',
          this.detalleError(error)
        );
        this.programarReintento();
      }
    });
  }

  private cargarLlamados(opciones: { sonarSiHayNuevo?: boolean } = {}): void {
    const sesion = this.sesionDispositivo();
    if (!sesion || !this.deviceAuthService.obtenerTokenPantallaPublica()) {
      return;
    }

    if (!this.pantallaOperativa()) {
      this.cargandoLlamados.set(false);
      this.reintentarConexion();
      return;
    }

    const ticketCallIdAnterior = this.llamados()[0]?.ticketCallId ?? null;
    this.cargandoLlamados.set(true);
    this.errores.set([]);
    this.mensaje.set(null);
    this.sincronizarRealtimePantalla(sesion.branchId, sesion.deviceId);

    this.operacionService.obtenerUltimosLlamadosPantalla({
      page: this.pagina(),
      pageSize: this.pageSize,
      branchId: sesion.branchId,
      displayId: sesion.deviceId,
      queueId: null
    }).subscribe({
      next: resultado => {
        this.marcarConexionOperativa(null);
        const ticketCallIdActual = resultado.items[0]?.ticketCallId ?? null;
        this.llamados.set(resultado.items);
        this.totalCount.set(resultado.totalCount);
        this.totalPages.set(resultado.totalPages);
        this.mensaje.set(ticketCallIdActual ? 'Llamados actualizados.' : 'Pantalla lista: esperando nuevos llamados.');
        this.cargandoLlamados.set(false);

        if (
          opciones.sonarSiHayNuevo &&
          ticketCallIdActual !== null &&
          ticketCallIdActual !== ticketCallIdAnterior
        ) {
          this.reproducirSonidoActualizacion();
        }
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.marcarConexionFallida(
          'PUBLIC_DISPLAY_LAST_CALLS_LOAD_FAILED',
          'WARNING',
          'No se pudieron actualizar los llamados. La pantalla conserva el ultimo estado disponible.',
          this.detalleError(error)
        );
        this.programarReintento();
        this.cargandoLlamados.set(false);
      }
    });
  }

  private aplicarLlamadoRealtime(evento: TicketCalledRealtimeDTO): void {
    const sesion = this.sesionDispositivo();
    if (!sesion || evento.branchId !== sesion.branchId) {
      return;
    }

    const llamado: UltimoLlamadoPantallaDTO = {
      displayId: sesion.deviceId,
      branchId: evento.branchId,
      ticketCallId: evento.ticketCallId,
      ticketId: evento.ticketId,
      issuedCode: evento.issuedCode,
      counterId: evento.counterId,
      counterName: evento.counterName,
      queueId: evento.queueId,
      queueName: evento.queueName,
      serviceId: evento.serviceId,
      serviceName: evento.serviceName,
      callAttempt: evento.callAttempt,
      callType: evento.callType,
      calledAt: evento.calledAt
    };

    const existe = this.llamados().some(item => item.ticketCallId === llamado.ticketCallId);
    this.llamados.update(items => [
      llamado,
      ...items.filter(item => item.ticketCallId !== llamado.ticketCallId)
    ].slice(0, this.pageSize));

    if (!existe) {
      const total = this.totalCount() + 1;
      this.totalCount.set(total);
      this.totalPages.set(Math.max(1, Math.ceil(total / this.pageSize)));
      this.reproducirSonidoActualizacion();
    }

    this.pagina.set(1);
    this.mensaje.set(`Nuevo llamado: ${evento.issuedCode} debe dirigirse a ${evento.counterName}.`);
  }

  private sincronizarRealtimePantalla(branchId: number, displayId: number): void {
    if (
      this.pantallaRealtimeActual?.branchId === branchId &&
      this.pantallaRealtimeActual.displayId === displayId
    ) {
      void this.turnosRealtimeService.unirPantallaPublica(branchId, displayId)
        .then(() => this.marcarRealtimeOperativo())
        .catch(error => this.manejarErrorRealtime(error));
      return;
    }

    this.liberarPantallaRealtimeActual();
    this.pantallaRealtimeActual = { branchId, displayId };
    void this.turnosRealtimeService.unirPantallaPublica(branchId, displayId)
      .then(() => this.marcarRealtimeOperativo())
      .catch(error => this.manejarErrorRealtime(error));
  }

  private liberarPantallaRealtimeActual(): void {
    const pantalla = this.pantallaRealtimeActual;
    this.pantallaRealtimeActual = null;

    if (pantalla) {
      void this.turnosRealtimeService.salirPantallaPublica(pantalla.branchId, pantalla.displayId)
        .catch(error => this.manejarErrorRealtime(error));
    }
  }

  private manejarErrorRealtime(error: unknown): void {
    const mensaje = error instanceof Error ? error.message : 'No se pudo conectar con realtime.';
    this.mensaje.set(`Realtime no disponible: ${mensaje}`);
    this.realtimeDegradado.set(true);
    this.detalleRealtime.set('El tiempo real esta en reintento. La pantalla seguira actualizando por consulta.');
    this.registrarEventoConexion(
      'PUBLIC_DISPLAY_REALTIME_UNAVAILABLE',
      'WARNING',
      'PUBLIC_DISPLAY_REALTIME',
      'La pantalla no pudo suscribirse a tiempo real. Seguira consultando y reintentando.',
      this.detalleError(error)
    );
    this.programarReintento();
  }

  private marcarRealtimeOperativo(): void {
    if (!this.realtimeDegradado()) {
      return;
    }

    this.realtimeDegradado.set(false);
    this.detalleRealtime.set('Tiempo real conectado.');
    this.registrarEventoConexion(
      'PUBLIC_DISPLAY_REALTIME_RECOVERED',
      'INFO',
      'PUBLIC_DISPLAY_REALTIME',
      'Tiempo real de pantalla recuperado.',
      'Suscripcion SignalR activa.'
    );
  }

  private obtenerAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }

    if (this.audioContext) {
      return this.audioContext;
    }

    const audioWindow = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioContextConstructor = audioWindow.AudioContext ?? audioWindow.webkitAudioContext;
    if (!AudioContextConstructor) {
      return null;
    }

    this.audioContext = new AudioContextConstructor();
    return this.audioContext;
  }

  private obtenerDocumento(): Document | null {
    return typeof document === 'undefined' ? null : document;
  }

  private sincronizarEstadoPantallaCompleta(): void {
    this.pantallaCompletaActiva.set(this.obtenerDocumento()?.fullscreenElement === this.areaClientes?.nativeElement);
  }

  private reproducirSonidoActualizacion(): void {
    const contexto = this.obtenerAudioContext();
    if (!contexto || contexto.state !== 'running') {
      this.sonidoHabilitado.set(false);
      return;
    }

    this.sonidoHabilitado.set(true);
    const inicio = contexto.currentTime;
    this.reproducirTono(contexto, 740, inicio, 0.18);
    this.reproducirTono(contexto, 980, inicio + 0.16, 0.26);
  }

  private reproducirTono(contexto: AudioContext, frecuencia: number, inicio: number, duracion: number): void {
    const oscilador = contexto.createOscillator();
    const ganancia = contexto.createGain();

    oscilador.type = 'sine';
    oscilador.frequency.setValueAtTime(frecuencia, inicio);

    ganancia.gain.setValueAtTime(0.0001, inicio);
    ganancia.gain.exponentialRampToValueAtTime(0.16, inicio + 0.025);
    ganancia.gain.exponentialRampToValueAtTime(0.0001, inicio + duracion);

    oscilador.connect(ganancia);
    ganancia.connect(contexto.destination);
    oscilador.start(inicio);
    oscilador.stop(inicio + duracion + 0.03);
  }

  private inicializarConectividad(): void {
    if (this.navegadorOffline()) {
      this.estadoConexionDispositivo.set('offline');
      this.detalleConexionDispositivo.set('El equipo no tiene conexion de red.');
    }
  }

  private manejarNavegadorOnline(): void {
    this.detalleConexionDispositivo.set('La red volvio. Validando conexion con TurnoSmart...');
    this.reintentarConexion();
  }

  private manejarNavegadorOffline(): void {
    this.marcarConexionFallida(
      'PUBLIC_DISPLAY_BROWSER_OFFLINE',
      'WARNING',
      'El equipo perdio conexion de red. La pantalla conserva el ultimo llamado visible.',
      'navigator.onLine=false'
    );
    this.programarReintento();
  }

  private marcarConexionOperativa(mensaje: string | null): void {
    const estadoAnterior = this.estadoConexionDispositivo();
    this.fallosConexion = 0;
    this.detenerReintento();
    this.estadoConexionDispositivo.set('online');
    this.detalleConexionDispositivo.set(mensaje ?? 'Conexion operativa con TurnoSmart.');
    this.ultimoHeartbeatAt.set(new Date());

    if (estadoAnterior !== 'online') {
      this.registrarEventoConexion(
        'PUBLIC_DISPLAY_CONNECTION_RECOVERED',
        'INFO',
        'PUBLIC_DISPLAY_CONNECTIVITY',
        'Conexion de pantalla recuperada.',
        this.detalleConexionDispositivo()
      );
    }
  }

  private marcarConexionFallida(
    eventType: string,
    severity: 'WARNING' | 'ERROR',
    message: string,
    details: string
  ): void {
    const estadoAnterior = this.estadoConexionDispositivo();
    this.fallosConexion += 1;
    const nuevoEstado: EstadoConexionDispositivo = this.navegadorOffline() || this.fallosConexion >= 2
      ? 'offline'
      : 'degraded';

    this.estadoConexionDispositivo.set(nuevoEstado);
    this.detalleConexionDispositivo.set(message);

    if (estadoAnterior !== nuevoEstado) {
      this.registrarEventoConexion(
        nuevoEstado === 'offline' ? 'PUBLIC_DISPLAY_CONNECTION_OFFLINE' : eventType,
        severity,
        'PUBLIC_DISPLAY_CONNECTIVITY',
        message,
        details
      );
    }
  }

  private programarReintento(): void {
    this.detenerReintento();
    const esperaMs = this.navegadorOffline() ? 15_000 : 10_000;
    this.proximoReintentoAt.set(new Date(Date.now() + esperaMs));
    this.retryTimer = setTimeout(() => this.enviarHeartbeat(true), esperaMs);
  }

  private registrarEventoConexion(
    eventType: string,
    severity: RegisterOperationalEventRequest['severity'],
    area: string,
    message: string,
    details: string
  ): void {
    const sesion = this.sesionDispositivo();
    if (!sesion) {
      return;
    }

    this.deviceOfflineEventsService.registrar(
      this.llaveEventosPendientes,
      {
        eventType,
        severity,
        branchId: sesion.branchId,
        deviceType: 'PUBLIC_DISPLAY',
        deviceId: sesion.deviceId,
        area,
        message,
        details
      },
      this.deviceAuthService.obtenerTokenPantallaPublica()
    );
  }

  private navegadorOffline(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  private detalleError(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    if (typeof error === 'object' && error !== null && 'message' in error) {
      return String((error as { message?: unknown }).message ?? 'Error de conexion.');
    }

    return String(error ?? 'Error de conexion.');
  }

  private sesionVigente(sesion: DeviceAuthResponse | null): boolean {
    if (!sesion) {
      return false;
    }

    const expiracionMs = new Date(sesion.expiresAt).getTime();
    return Number.isFinite(expiracionMs) && expiracionMs > Date.now();
  }

  private extraerErroresAutenticacion(error: unknown): string[] {
    if ((error as { status?: number }).status === 401) {
      return ['No pudimos autenticar esta pantalla. Revisa el codigo y el secreto del dispositivo.'];
    }

    return extraerErrores(error);
  }

  private normalizarTexto(valor: unknown): string | null {
    if (typeof valor !== 'string') {
      return null;
    }

    const texto = valor.trim();
    return texto ? texto : null;
  }
}
