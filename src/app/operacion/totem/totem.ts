import { DatePipe } from '@angular/common';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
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
import { RegisterOperationalEventRequest, ServicioDisponibleTotemDTO, TicketEmitidoDTO } from '../operacion';
import { OperacionService } from '../operacion.service';

type CampoTeclado = 'customerName' | 'customerDocument';
type TipoTeclado = 'nombre' | 'documento';
type EstadoConexionDispositivo = 'online' | 'degraded' | 'offline' | 'retrying';

interface EstadoTeclado {
  campo: CampoTeclado;
  tipo: TipoTeclado;
  titulo: string;
  ayuda: string;
}

@Component({
  selector: 'app-totem',
  imports: [DatePipe, ReactiveFormsModule, MostrarErrores],
  templateUrl: './totem.html',
  styleUrl: './totem.css'
})
export class Totem implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private deviceAuthService = inject(DeviceAuthService);
  private deviceQrReaderService = inject(DeviceQrReaderService);
  private deviceOfflineEventsService = inject(DeviceOfflineEventsService);
  private host = inject(ElementRef<HTMLElement>);
  private readonly llaveModoTouch = 'turnosmart-totem-touch-mode';
  private readonly llaveEventosPendientes = 'turnosmart-totem-offline-events';
  private readonly manejarOnline = () => this.manejarNavegadorOnline();
  private readonly manejarOffline = () => this.manejarNavegadorOffline();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private qrScanTimer: ReturnType<typeof setTimeout> | null = null;
  private qrStream: MediaStream | null = null;
  private fallosConexion = 0;

  @ViewChild('qrVideoTotem') private qrVideo?: ElementRef<HTMLVideoElement>;

  sesionDispositivo = this.deviceAuthService.totemActual;
  servicios = signal<ServicioDisponibleTotemDTO[]>([]);
  servicioSeleccionado = signal<ServicioDisponibleTotemDTO | null>(null);
  ticketEmitido = signal<TicketEmitidoDTO | null>(null);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  panelDispositivoAbierto = signal(false);
  pantallaCompleta = signal(false);
  tecladoActivo = signal<EstadoTeclado | null>(null);
  estadoConexionDispositivo = signal<EstadoConexionDispositivo>(
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online'
  );
  detalleConexionDispositivo = signal('Conexion operativa con TurnoSmart.');
  ultimoHeartbeatAt = signal<Date | null>(null);
  proximoReintentoAt = signal<Date | null>(null);
  pantallaTouchDetectada = signal(false);
  modoTouch = signal(false);
  cargandoServicios = signal(false);
  emitiendo = signal(false);
  autenticandoDispositivo = signal(false);
  qrSoportado = signal(this.deviceQrReaderService.estaSoportado());
  lectorQrActivo = signal(false);
  leyendoQr = signal(false);
  mensajeQr = signal<string | null>(null);
  pagina = signal(1);
  totalCount = signal(0);
  totalPages = signal(0);
  dispositivoOperativo = computed(() => {
    const sesion = this.sesionDispositivo();
    return this.estadoConexionDispositivo() === 'online' &&
      Boolean(sesion) &&
      this.sesionVigente(sesion);
  });
  emisionBloqueadaPorConexion = computed(() =>
    Boolean(this.sesionDispositivo()) && this.estadoConexionDispositivo() !== 'online'
  );
  readonly pageSize = 12;
  readonly filasTecladoNombre = [
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
    ['Espacio', 'Borrar', 'Limpiar']
  ];
  readonly filasTecladoDocumento = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['0', 'K', '-'],
    ['Borrar', 'Limpiar']
  ];

  dispositivoForm = this.fb.group({
    code: ['', [Validators.required, Validators.maxLength(40)]],
    secret: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(200)]]
  });

  filtrosForm = this.fb.group({
    search: ['']
  });

  emisionForm = this.fb.group({
    customerName: ['', [Validators.required, Validators.maxLength(120)]],
    customerDocument: ['', [Validators.required, Validators.maxLength(30), Validators.pattern('^[0-9A-Z-]+$')]]
  });

  ngOnInit(): void {
    this.inicializarModoTouch();
    this.inicializarConectividad();
    this.autocompletarInstalacionDesdeUrl();

    const sesion = this.sesionDispositivo();
    if (sesion) {
      this.aplicarSesionDispositivo(sesion, false);
    }
  }

  ngOnDestroy(): void {
    window.removeEventListener('online', this.manejarOnline);
    window.removeEventListener('offline', this.manejarOffline);
    this.detenerLectorQr();
    this.detenerReintento();
    this.detenerHeartbeat();
  }

  @HostListener('document:fullscreenchange')
  sincronizarPantallaCompleta(): void {
    this.pantallaCompleta.set(Boolean(document.fullscreenElement));
  }

  alternarPanelDispositivo(): void {
    this.panelDispositivoAbierto.update(valor => !valor);
  }

  alternarModoTouch(): void {
    const nuevoValor = !this.modoTouch();
    this.modoTouch.set(nuevoValor);
    localStorage.setItem(this.llaveModoTouch, nuevoValor ? 'touch' : 'standard');

    if (!nuevoValor) {
      this.cerrarTeclado();
    }
  }

  alternarPantallaCompleta(): void {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }

    const target = this.host.nativeElement;
    if (!target.requestFullscreen) {
      this.errores.set(['Este navegador no permite activar pantalla completa desde la aplicacion.']);
      return;
    }

    this.panelDispositivoAbierto.set(false);
    void target.requestFullscreen()
      .then(() => this.pantallaCompleta.set(true))
      .catch(() => this.errores.set(['No se pudo activar pantalla completa. Intentalo nuevamente.']));
  }

  loginDispositivo(): void {
    if (this.dispositivoForm.invalid || this.autenticandoDispositivo()) {
      this.dispositivoForm.markAllAsTouched();
      return;
    }

    this.autenticandoDispositivo.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.deviceAuthService.loginTotem({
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
    this.aplicarTextoInstalacion(texto, 'Paquete cargado. Revisa los datos y conecta el totem.');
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

      this.aplicarTextoInstalacion(textoQr, 'QR leido desde imagen. Revisa los datos y conecta el totem.');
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
          this.aplicarTextoInstalacion(textoQr, 'QR leido. Revisa los datos y conecta el totem.');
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
    this.detenerHeartbeat();
    this.detenerReintento();
    this.deviceAuthService.logoutTotem().subscribe({ error: () => undefined });
    this.servicios.set([]);
    this.servicioSeleccionado.set(null);
    this.ticketEmitido.set(null);
    this.totalCount.set(0);
    this.totalPages.set(0);
    this.pagina.set(1);
    this.estadoConexionDispositivo.set(this.navegadorOffline() ? 'offline' : 'online');
    this.detalleConexionDispositivo.set(this.navegadorOffline() ? 'El equipo no tiene conexion de red.' : 'Conexion operativa con TurnoSmart.');
    this.mensaje.set('Sesion de totem cerrada.');
  }

  buscarServicios(): void {
    if (!this.sesionDispositivo() || !this.deviceAuthService.obtenerTokenTotem()) {
      this.errores.set(['Autentica el totem antes de consultar servicios.']);
      return;
    }

    if (!this.dispositivoOperativo()) {
      this.mensaje.set('El totem esta sin conexion operativa. Reintentaremos antes de consultar servicios.');
      this.reintentarConexion();
      return;
    }

    this.pagina.set(1);
    this.cargarServiciosDisponibles();
  }

  reintentarConexion(): void {
    this.detenerReintento();
    this.enviarHeartbeat(true);
  }

  etiquetaConexionDispositivo(): string {
    return this.estadoConexionDispositivo() === 'online'
      ? 'Dispositivo conectado'
      : this.estadoConexionDispositivo() === 'retrying'
        ? 'Reintentando conexion'
        : this.estadoConexionDispositivo() === 'degraded'
          ? 'Conexion inestable'
          : 'Sin conexion';
  }

  claseConexionDispositivo(): string {
    return this.estadoConexionDispositivo() === 'online'
      ? 'status-pill connected'
      : this.estadoConexionDispositivo() === 'retrying'
        ? 'status-pill retrying'
        : this.estadoConexionDispositivo() === 'degraded'
          ? 'status-pill warning'
          : 'status-pill danger';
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

  private autocompletarInstalacionDesdeUrl(): void {
    const credenciales = leerCredencialesInstalacionActual();
    if (!credenciales) {
      return;
    }

    this.aplicarCredencialesInstalacion(credenciales);
    this.limpiarPayloadUrlInstalacion();
  }

  private aplicarCredencialesInstalacion(credenciales: CredencialesInstalacionDispositivo): boolean {
    if (!tipoDispositivoCoincide(credenciales, 'TOTEM')) {
      this.errores.set(['El paquete corresponde a una pantalla publica. Abre la ruta /pantalla-publica para instalarlo.']);
      return false;
    }

    this.dispositivoForm.patchValue({
      code: credenciales.code,
      secret: credenciales.secret
    });
    this.dispositivoForm.markAsDirty();
    this.errores.set([]);
    this.mensaje.set('Paquete cargado. Revisa los datos y conecta el totem.');
    return true;
  }

  private limpiarPayloadUrlInstalacion(): void {
    const location = globalThis.location;
    if (!location?.hash.includes(PARAMETRO_INSTALACION_DISPOSITIVO)) {
      return;
    }

    globalThis.history?.replaceState(null, '', `${location.pathname}${location.search}`);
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
    if (!this.sesionDispositivo() || !this.deviceAuthService.obtenerTokenTotem()) {
      this.detenerHeartbeat();
      return;
    }

    if (this.navegadorOffline()) {
      this.marcarConexionFallida(
        'TOTEM_BROWSER_OFFLINE',
        'WARNING',
        'El equipo no tiene conexion de red. La emision de tickets queda pausada.',
        'navigator.onLine=false'
      );
      this.programarReintento();
      return;
    }

    if (this.estadoConexionDispositivo() !== 'online') {
      this.estadoConexionDispositivo.set('retrying');
      this.detalleConexionDispositivo.set('Reintentando conexion con TurnoSmart...');
    }

    this.deviceAuthService.heartbeatTotem().subscribe({
      next: () => {
        this.marcarConexionOperativa(manual ? 'Conexion restablecida. El totem puede emitir tickets.' : null);
        this.deviceOfflineEventsService.enviarPendientes(
          this.llaveEventosPendientes,
          this.deviceAuthService.obtenerTokenTotem()
        );
      },
      error: error => {
        const detalle = this.detalleError(error);
        this.marcarConexionFallida(
          'TOTEM_HEARTBEAT_FAILED',
          'WARNING',
          'No pudimos confirmar conexion con la API. La emision queda bloqueada hasta recuperar servicio.',
          detalle
        );
        this.programarReintento();
      }
    });
  }

  limpiarFiltros(): void {
    this.filtrosForm.reset({
      search: ''
    });
    this.servicios.set([]);
    this.servicioSeleccionado.set(null);
    this.ticketEmitido.set(null);
    this.totalCount.set(0);
    this.totalPages.set(0);
    this.pagina.set(1);
  }

  paginaAnterior(): void {
    if (this.pagina() <= 1) {
      return;
    }

    if (!this.dispositivoOperativo()) {
      this.reintentarConexion();
      return;
    }

    this.pagina.update(valor => valor - 1);
    this.cargarServiciosDisponibles();
  }

  paginaSiguiente(): void {
    if (this.pagina() >= this.totalPages()) {
      return;
    }

    if (!this.dispositivoOperativo()) {
      this.reintentarConexion();
      return;
    }

    this.pagina.update(valor => valor + 1);
    this.cargarServiciosDisponibles();
  }

  dispositivoControl(nombre: string): FormControl {
    return this.dispositivoForm.get(nombre) as FormControl;
  }

  seleccionarServicio(servicio: ServicioDisponibleTotemDTO): void {
    if (!this.dispositivoOperativo()) {
      this.mensaje.set('El totem esta sin conexion operativa. No se puede seleccionar ni emitir hasta reconectar.');
      this.reintentarConexion();
      return;
    }

    this.servicioSeleccionado.set(servicio);
    this.ticketEmitido.set(null);
    this.mensaje.set(null);
    this.errores.set([]);
  }

  abrirTeclado(campo: CampoTeclado): void {
    if (!this.modoTouch()) {
      return;
    }

    this.errores.set([]);
    this.tecladoActivo.set(campo === 'customerName'
      ? {
          campo,
          tipo: 'nombre',
          titulo: 'Ingresa tu nombre',
          ayuda: 'Usa el teclado de la pantalla para escribir tu nombre.'
        }
      : {
          campo,
          tipo: 'documento',
          titulo: 'Ingresa tu documento',
          ayuda: 'Usa solo numeros, letras y guion.'
        });
  }

  cerrarTeclado(): void {
    this.tecladoActivo.set(null);
  }

  confirmarTeclado(): void {
    const teclado = this.tecladoActivo();
    if (!teclado) {
      return;
    }

    const control = this.campoEmisionControl(teclado.campo);
    control.setValue(this.normalizarValorCampo(teclado.campo, control.value ?? ''));
    control.markAsTouched();

    if (control.invalid) {
      return;
    }

    this.cerrarTeclado();
  }

  escribirTecla(tecla: string): void {
    const teclado = this.tecladoActivo();
    if (!teclado) {
      return;
    }

    const control = this.campoEmisionControl(teclado.campo);
    const valorActual = String(control.value ?? '');
    const maximo = teclado.campo === 'customerName' ? 120 : 30;
    let nuevoValor = valorActual;

    if (tecla === 'Borrar') {
      nuevoValor = valorActual.slice(0, -1);
    } else if (tecla === 'Limpiar') {
      nuevoValor = '';
    } else if (tecla === 'Espacio') {
      if (teclado.tipo === 'nombre' && valorActual.length < maximo && valorActual.trim().length > 0) {
        nuevoValor = `${valorActual.replace(/\s+$/g, '')} `;
      }
    } else if (valorActual.length < maximo && this.teclaPermitida(teclado.tipo, tecla)) {
      nuevoValor = `${valorActual}${tecla}`;
    }

    control.setValue(this.normalizarValorCampo(teclado.campo, nuevoValor));
    control.markAsDirty();
  }

  campoEmisionControl(nombre: CampoTeclado): FormControl {
    return this.emisionForm.get(nombre) as FormControl;
  }

  valorCampo(nombre: CampoTeclado): string {
    return String(this.campoEmisionControl(nombre).value ?? '');
  }

  mensajeErrorCampo(nombre: CampoTeclado): string | null {
    const control = this.campoEmisionControl(nombre);
    if (!control.touched || !control.invalid) {
      return null;
    }

    if (control.hasError('required')) {
      return nombre === 'customerName'
        ? 'Ingresa tu nombre para emitir el ticket.'
        : 'Ingresa tu documento para emitir el ticket.';
    }

    if (control.hasError('pattern')) {
      return 'Usa solo numeros, letras y guion.';
    }

    if (control.hasError('maxlength')) {
      return 'El texto ingresado es demasiado largo.';
    }

    return 'Revisa este dato antes de continuar.';
  }

  normalizarDocumentoManual(): void {
    const control = this.campoEmisionControl('customerDocument');
    const valor = this.normalizarValorCampo('customerDocument', control.value ?? '');
    control.setValue(valor, { emitEvent: false });
  }

  emitirTicket(): void {
    const sesion = this.sesionDispositivo();
    const servicio = this.servicioSeleccionado();
    if (!sesion || !servicio || this.emitiendo()) {
      return;
    }

    if (!this.deviceAuthService.obtenerTokenTotem()) {
      this.errores.set(['La sesion del totem expiro. Autentica el dispositivo nuevamente.']);
      return;
    }

    if (!this.dispositivoOperativo()) {
      this.registrarEventoConexion(
        'TOTEM_EMISSION_BLOCKED_OFFLINE',
        'WARNING',
        'TOTEM_ISSUE_TICKET',
        'Emision bloqueada por conexion no operativa.',
        this.detalleConexionDispositivo()
      );
      this.errores.set(['No podemos emitir tickets mientras el totem este sin conexion operativa. Reintentando conexion...']);
      this.reintentarConexion();
      return;
    }

    this.prepararDatosCliente();

    if (this.emisionForm.invalid) {
      this.emisionForm.markAllAsTouched();
      return;
    }

    this.emitiendo.set(true);
    this.errores.set([]);
    this.mensaje.set(null);
    this.ticketEmitido.set(null);

    this.operacionService.emitirTicketTotem({
      branchId: sesion.branchId,
      queueServiceId: servicio.queueServiceId,
      totemId: sesion.deviceId,
      customerName: this.normalizarTexto(this.emisionForm.controls.customerName.value) ?? '',
      customerDocument: this.normalizarTexto(this.emisionForm.controls.customerDocument.value) ?? '',
      ticketDate: null
    }).subscribe({
      next: ticket => {
        this.ticketEmitido.set(ticket);
        this.mensaje.set(`Ticket ${ticket.issuedCode} emitido.`);
        this.emisionForm.patchValue({
          customerName: '',
          customerDocument: ''
        });
        this.cerrarTeclado();
        this.emitiendo.set(false);
        setTimeout(() => this.imprimirTicket(ticket, true), 120);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.marcarConexionFallida(
          'TOTEM_TICKET_ISSUE_FAILED',
          'WARNING',
          'No se pudo emitir el ticket. Si el problema es de conexion, el totem seguira reintentando.',
          this.detalleError(error)
        );
        this.programarReintento();
        this.emitiendo.set(false);
      }
    });
  }

  imprimirTicket(ticket: TicketEmitidoDTO | null = this.ticketEmitido(), automatico = false): void {
    const sesion = this.sesionDispositivo();
    if (!ticket || !sesion) {
      return;
    }

    if (typeof window.print !== 'function') {
      this.registrarEventoImpresion(
        'PRINT_ERROR',
        'ERROR',
        ticket,
        'Este navegador no expone la funcion de impresion.',
        automatico
      );
      this.errores.set(['Este dispositivo no permite imprimir desde el navegador.']);
      return;
    }

    try {
      this.registrarEventoImpresion('PRINT_REQUESTED', 'INFO', ticket, 'Impresion solicitada.', automatico);
      window.print();
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      this.registrarEventoImpresion('PRINT_ERROR', 'ERROR', ticket, detalle, automatico);
      this.errores.set(['No se pudo enviar el ticket a impresion. Revisa la impresora del totem.']);
    }
  }

  private aplicarSesionDispositivo(sesion: DeviceAuthResponse, mostrarMensaje: boolean): void {
    this.servicios.set([]);
    this.servicioSeleccionado.set(null);
    this.ticketEmitido.set(null);
    this.totalCount.set(0);
    this.totalPages.set(0);
    this.pagina.set(1);
    this.panelDispositivoAbierto.set(false);
    this.fallosConexion = 0;
    this.estadoConexionDispositivo.set(this.navegadorOffline() ? 'offline' : 'online');
    this.detalleConexionDispositivo.set(this.navegadorOffline()
      ? 'El equipo no tiene conexion de red. La emision se habilitara al reconectar.'
      : 'Conexion operativa con TurnoSmart.');

    if (mostrarMensaje) {
      this.mensaje.set(`Totem ${sesion.name} autenticado.`);
    }

    this.cargarServiciosDisponibles();
    this.iniciarHeartbeat();
  }

  private cargarServiciosDisponibles(): void {
    const sesion = this.sesionDispositivo();
    if (!sesion || !this.deviceAuthService.obtenerTokenTotem()) {
      return;
    }

    if (!this.dispositivoOperativo()) {
      this.cargandoServicios.set(false);
      this.reintentarConexion();
      return;
    }

    this.cargandoServicios.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.obtenerServiciosDisponiblesTotem({
      page: this.pagina(),
      pageSize: this.pageSize,
      branchId: sesion.branchId,
      totemId: sesion.deviceId,
      queueId: null,
      search: this.normalizarTexto(this.filtrosForm.controls.search.value)
    }).subscribe({
      next: resultado => {
        this.marcarConexionOperativa(null);
        this.servicios.set(resultado.items);
        this.totalCount.set(resultado.totalCount);
        this.totalPages.set(resultado.totalPages);
        this.cargandoServicios.set(false);
      },
      error: error => {
        if (!this.servicios().length) {
          this.totalCount.set(0);
          this.totalPages.set(0);
        }
        this.errores.set(extraerErrores(error));
        this.marcarConexionFallida(
          'TOTEM_SERVICES_LOAD_FAILED',
          'WARNING',
          'No se pudieron actualizar los servicios del totem. Se mantiene bloqueada la emision hasta recuperar conexion.',
          this.detalleError(error)
        );
        this.programarReintento();
        this.cargandoServicios.set(false);
      }
    });
  }

  private registrarEventoImpresion(
    eventType: 'PRINT_REQUESTED' | 'PRINT_ERROR',
    severity: 'INFO' | 'ERROR',
    ticket: TicketEmitidoDTO,
    details: string,
    automatico: boolean
  ): void {
    const sesion = this.sesionDispositivo();
    if (!sesion) {
      return;
    }

    this.operacionService.registrarEventoOperacional({
      eventType,
      severity,
      branchId: sesion.branchId,
      deviceType: 'TOTEM',
      deviceId: sesion.deviceId,
      area: automatico ? 'TOTEM_AUTO_PRINT' : 'TOTEM_MANUAL_PRINT',
      message: `Ticket ${ticket.issuedCode}`,
      details
    }, this.deviceAuthService.obtenerTokenTotem()).subscribe({ error: () => undefined });
  }

  private inicializarConectividad(): void {
    window.addEventListener('online', this.manejarOnline);
    window.addEventListener('offline', this.manejarOffline);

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
      'TOTEM_BROWSER_OFFLINE',
      'WARNING',
      'El equipo perdio conexion de red. La emision de tickets queda pausada.',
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
        'TOTEM_CONNECTION_RECOVERED',
        'INFO',
        'TOTEM_CONNECTIVITY',
        'Conexion del totem recuperada.',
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
        nuevoEstado === 'offline' ? 'TOTEM_CONNECTION_OFFLINE' : eventType,
        severity,
        'TOTEM_CONNECTIVITY',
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
        deviceType: 'TOTEM',
        deviceId: sesion.deviceId,
        area,
        message,
        details
      },
      this.deviceAuthService.obtenerTokenTotem()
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
      return ['No pudimos autenticar este totem. Revisa el codigo y el secreto del dispositivo.'];
    }

    return extraerErrores(error);
  }

  private inicializarModoTouch(): void {
    const detectado = this.detectarPantallaTouch();
    this.pantallaTouchDetectada.set(detectado);

    const modoGuardado = localStorage.getItem(this.llaveModoTouch);
    if (modoGuardado === 'touch') {
      this.modoTouch.set(true);
      return;
    }

    if (modoGuardado === 'standard') {
      this.modoTouch.set(false);
      return;
    }

    this.modoTouch.set(detectado);
  }

  private detectarPantallaTouch(): boolean {
    return navigator.maxTouchPoints > 0 ||
      window.matchMedia('(any-pointer: coarse)').matches ||
      window.matchMedia('(pointer: coarse)').matches;
  }

  private prepararDatosCliente(): void {
    const customerName = String(this.emisionForm.controls.customerName.value ?? '')
      .trim()
      .replace(/\s{2,}/g, ' ');
    const customerDocument = this.normalizarValorCampo(
      'customerDocument',
      this.emisionForm.controls.customerDocument.value ?? ''
    );

    this.emisionForm.patchValue({ customerName, customerDocument }, { emitEvent: false });
  }

  private teclaPermitida(tipo: TipoTeclado, tecla: string): boolean {
    return tipo === 'nombre'
      ? /^[A-Z]$/.test(tecla)
      : /^[0-9A-Z-]$/.test(tecla);
  }

  private normalizarValorCampo(campo: CampoTeclado, valor: string): string {
    if (campo === 'customerDocument') {
      return valor.toUpperCase().replace(/[^0-9A-Z-]/g, '').slice(0, 30);
    }

    return valor.toUpperCase().replace(/[^A-Z ]/g, '').replace(/\s{2,}/g, ' ').slice(0, 120);
  }

  private normalizarTexto(valor: unknown): string | null {
    if (typeof valor !== 'string') {
      return null;
    }

    const texto = valor.trim();
    return texto ? texto : null;
  }
}
