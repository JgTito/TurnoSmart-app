import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, Subscription, forkJoin } from 'rxjs';
import {
  ModalMensaje,
  ModalMensajeTipo
} from '../../compartidos/componentes/modal-mensaje/modal-mensaje';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import {
  CounterSessionClosedRealtimeDTO,
  CounterSessionOpenedRealtimeDTO,
  CounterSessionPausedRealtimeDTO,
  CounterSessionResumedRealtimeDTO,
  QueuePausedRealtimeDTO,
  QueueResumedRealtimeDTO,
  TicketCalledRealtimeDTO,
  TicketUpdatedRealtimeDTO
} from '../../realtime/realtime';
import { TurnosRealtimeService } from '../../realtime/turnos-realtime.service';
import { rolesOperacion } from '../../seguridad/seguridad';
import { SeguridadService } from '../../seguridad/seguridad.service';
import {
  CounterSessionMonitoringItemDTO,
  LLAVE_SESION_MODULO,
  LLAVE_ULTIMO_TICKET_MODULO,
  QueueServiceSelectOptionDTO,
  QueuePauseMonitoringItemDTO,
  SelectOptionDTO,
  SesionModuloDTO,
  TicketEstadoWorkflowDTO,
  TicketTimelineDTO,
  TicketTimelineEventDTO,
  TicketLlamadoDTO,
  esErrorSesionModuloInvalida,
  limpiarSesionModuloGuardada
} from '../operacion';
import { OperacionService } from '../operacion.service';

interface UltimoTicketModuloGuardado {
  counterSessionId: number;
  ticket: TicketLlamadoDTO;
}

interface ModalAtencion {
  tipo: ModalMensajeTipo;
  titulo: string;
  mensaje: string;
  detalles?: string[];
  textoConfirmar?: string;
  textoCancelar?: string;
  mostrarCancelar?: boolean;
  accionConfirmar?: () => void;
}

interface FilaPausadaOperacion {
  branchId: number;
  queueId: number;
  queueName: string;
  pauseReasonName: string;
  pausedAt: string;
  pausedByStaffName: string | null;
  notes: string | null;
}

@Component({
  selector: 'app-atencion',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, ModalMensaje],
  templateUrl: './atencion.html',
  styleUrls: ['./atencion.css', './atencion-modal.css', './atencion-timeline.css']
})
export class Atencion implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private seguridadService = inject(SeguridadService);
  private turnosRealtimeService = inject(TurnosRealtimeService);
  private router = inject(Router);
  private subscription = new Subscription();
  private readonly llaveSesion = LLAVE_SESION_MODULO;
  private readonly llaveUltimoTicket = LLAVE_ULTIMO_TICKET_MODULO;
  private readonly llavePausaSesion = 'turnosmart-counter-session-paused';
  private readonly sesionInicial = this.obtenerSesionGuardada();
  private sedeRealtimeActual: number | null = null;
  private estadoOperativoTimer: ReturnType<typeof setTimeout> | null = null;

  sucursales = signal<SelectOptionDTO[]>([]);
  modulosSesion = signal<SelectOptionDTO[]>([]);
  filasSesion = signal<SelectOptionDTO[]>([]);
  motivosPausaSesion = signal<SelectOptionDTO[]>([]);
  destinosTransferencia = signal<QueueServiceSelectOptionDTO[]>([]);
  filasPausadas = signal<Map<string, FilaPausadaOperacion>>(new Map());
  queueIdLlamadoSeleccionada = signal<number | null>(null);
  sesionActual = signal<SesionModuloDTO | null>(this.sesionInicial);
  ultimoTicket = signal<TicketLlamadoDTO | null>(this.obtenerUltimoTicketGuardado(this.sesionInicial));
  estadoTicketActual = signal<TicketEstadoWorkflowDTO | null>(null);
  timelineTicketActual = signal<TicketTimelineDTO | null>(null);
  ventanillaPausada = signal(this.obtenerPausaGuardada(this.sesionInicial));
  sesionCerradaRemota = signal(false);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  modalAtencion = signal<ModalAtencion | null>(null);
  modalDerivacionAbierto = signal(false);
  cargando = signal(false);
  cargandoDestinosTransferencia = signal(false);
  cargandoTimelineTicketActual = signal(false);
  ejecutando = signal(false);

  usuario = computed(() => this.seguridadService.usuarioActual());
  nombreUsuario = computed(() => this.usuario()?.displayName || this.usuario()?.email || 'Funcionario');
  rolPrincipal = computed(() => this.usuario()?.roles?.[0] ?? 'Sin rol');
  puedeAdministrarFilas = computed(() => this.seguridadService.tieneAlgunRol(rolesOperacion));
  estadoRealtime = computed(() => {
    if (this.turnosRealtimeService.reconectando()) {
      return 'Reconectando';
    }

    return this.turnosRealtimeService.conectado() ? 'Realtime activo' : 'Realtime pendiente';
  });
  claseRealtime = computed(() => this.turnosRealtimeService.conectado()
    ? 'badge badge--success'
    : 'badge badge--muted');
  sesionAbierta = computed(() => Boolean(this.sesionActual()));
  ticketActual = computed(() => {
    const ticket = this.ultimoTicket();
    return ticket?.hasTicket ? ticket : null;
  });
  estadoVentanilla = computed(() => {
    if (this.sesionCerradaRemota() && !this.sesionActual()) {
      return 'Cerrada por administracion';
    }

    if (!this.sesionActual()) {
      return 'Cerrada';
    }

    return this.ventanillaPausada() ? 'En pausa' : 'Ventanilla activa';
  });
  descripcionEstadoVentanilla = computed(() => {
    if (this.sesionCerradaRemota() && !this.sesionActual()) {
      return 'La sesion local fue cerrada desde supervision. Abre una nueva ventanilla para continuar.';
    }

    if (!this.sesionActual()) {
      return 'Selecciona una sucursal y ventanilla para comenzar.';
    }

    return this.ventanillaPausada()
      ? 'La ventanilla esta pausada temporalmente.'
      : 'Lista para llamar y atender tickets.';
  });
  puedeRellamar = computed(() => {
    const ticket = this.ultimoTicket();
    return Boolean(this.sesionActual() && !this.ventanillaPausada() && ticket?.hasTicket && ticket.ticketId);
  });
  ticketCerradoActual = computed(() => {
    const ticket = this.estadoTicketActual();
    return Boolean(ticket?.completedAt || ticket?.cancelledAt || ticket?.noShowAt);
  });
  ticketEnAtencion = computed(() => Boolean(this.estadoTicketActual()?.serviceStartedAt && !this.ticketCerradoActual()));
  puedeOperarTicket = computed(() => Boolean(this.puedeRellamar() && !this.ticketCerradoActual()));
  puedeDerivarTicket = computed(() => Boolean(this.puedeRellamar() && this.estadoTicketActual() && !this.ticketCerradoActual()));
  destinosTransferenciaDisponibles = computed(() => {
    const ticket = this.estadoTicketActual();
    return this.destinosTransferencia().filter(destino =>
      !ticket || destino.queueId !== ticket.queueId || destino.serviceId !== ticket.serviceId);
  });
  filaLlamadoPausada = computed(() => {
    const sesion = this.sesionActual();
    const queueId = this.queueIdLlamadoSeleccionada();
    return sesion && queueId ? this.obtenerFilaPausada(sesion.branchId, queueId) : null;
  });
  filasSesionPausadas = computed(() => {
    const sesion = this.sesionActual();
    if (!sesion) {
      return [];
    }

    return this.filasSesion()
      .map(fila => this.obtenerFilaPausada(sesion.branchId, Number(fila.value)))
      .filter((fila): fila is FilaPausadaOperacion => Boolean(fila));
  });
  puedeLlamarSiguiente = computed(() =>
    Boolean(this.sesionActual() && !this.ventanillaPausada() && !this.filaLlamadoPausada() && !this.ejecutando()));
  estadoOperativoModulo = computed(() => {
    if (this.sesionCerradaRemota() && !this.sesionActual()) {
      return 'Sesion remota cerrada';
    }

    if (!this.sesionActual()) {
      return 'Modulo cerrado';
    }

    if (this.ventanillaPausada()) {
      return 'Modulo en pausa';
    }

    if (this.filaLlamadoPausada()) {
      return 'Fila seleccionada pausada';
    }

    return this.ticketActual() ? 'Atendiendo ticket' : 'Disponible para llamar';
  });
  detalleOperativoModulo = computed(() => {
    const filaPausada = this.filaLlamadoPausada();
    if (filaPausada) {
      return `${filaPausada.queueName}: ${filaPausada.pauseReasonName}`;
    }

    const pausadas = this.filasSesionPausadas();
    if (pausadas.length > 0) {
      return `${pausadas.length} fila(s) asignadas estan pausadas.`;
    }

    return this.descripcionEstadoVentanilla();
  });

  sesionForm = this.fb.group({
    branchId: ['', [Validators.required]],
    counterId: ['', [Validators.required]]
  });

  llamadaForm = this.fb.group({
    queueId: ['']
  });

  pausaSesionForm = this.fb.group({
    pauseReasonId: ['', [Validators.required]],
    notes: ['']
  });

  accionTicketForm = this.fb.group({
    notes: ['']
  });

  derivacionForm = this.fb.group({
    toQueueServiceId: ['', [Validators.required]],
    reason: ['']
  });

  ngOnInit(): void {
    this.cargarOpcionesIniciales();
    this.cargarDestinosTransferencia(this.sesionInicial?.branchId ?? null);

    const ticketId = this.ultimoTicket()?.ticketId;
    if (ticketId) {
      this.cargarDetalleTicketActual(ticketId);
      this.cargarTimelineTicketActual(ticketId);
    }

    this.subscription.add(
      this.turnosRealtimeService.ticketCalled$.subscribe(evento => this.aplicarTicketLlamadoRealtime(evento))
    );

    this.subscription.add(
      this.turnosRealtimeService.ticketUpdated$.subscribe(evento => this.aplicarTicketActualizadoRealtime(evento))
    );

    this.subscription.add(
      this.turnosRealtimeService.counterSessionOpened$.subscribe(evento => this.aplicarSesionAbiertaRealtime(evento))
    );

    this.subscription.add(
      this.turnosRealtimeService.counterSessionClosed$.subscribe(evento => this.aplicarSesionCerradaRealtime(evento))
    );

    this.subscription.add(
      this.turnosRealtimeService.counterSessionPaused$.subscribe(evento => this.aplicarSesionPausadaRealtime(evento))
    );

    this.subscription.add(
      this.turnosRealtimeService.counterSessionResumed$.subscribe(evento => this.aplicarSesionReanudadaRealtime(evento))
    );

    this.subscription.add(
      this.turnosRealtimeService.queuePaused$.subscribe(evento => this.aplicarFilaPausadaRealtime(evento))
    );

    this.subscription.add(
      this.turnosRealtimeService.queueResumed$.subscribe(evento => this.aplicarFilaReanudadaRealtime(evento))
    );

    this.subscription.add(
      this.llamadaForm.controls.queueId.valueChanges.subscribe(value => {
        this.queueIdLlamadoSeleccionada.set(this.normalizarNumero(value));
      })
    );

    this.subscription.add(
      this.sesionForm.controls.branchId.valueChanges.subscribe(value => {
        const branchId = this.normalizarNumero(value);
        this.sesionForm.controls.counterId.setValue('');
        this.llamadaForm.controls.queueId.setValue('');
        this.cargarOpcionesSesion(branchId);
      })
    );

  }

  ngOnDestroy(): void {
    this.liberarRealtimeSesion();
    this.subscription.unsubscribe();
    if (this.estadoOperativoTimer) {
      clearTimeout(this.estadoOperativoTimer);
    }
  }

  abrirSesion(): void {
    if (this.sesionForm.invalid || this.ejecutando()) {
      this.sesionForm.markAllAsTouched();
      return;
    }

    this.ejecutar(() => this.operacionService.abrirSesion({
      branchId: this.normalizarNumero(this.sesionForm.controls.branchId.value) ?? 0,
      counterId: this.normalizarNumero(this.sesionForm.controls.counterId.value) ?? 0
    }).subscribe({
      next: sesion => {
        const ultimoTicketSesion = this.aplicarSesionActiva(sesion);
        this.mensaje.set(ultimoTicketSesion?.hasTicket
          ? `Sesion de modulo abierta. Ultimo ticket recuperado: ${ultimoTicketSesion.issuedCode}.`
          : 'Sesion de modulo abierta.');
        this.ejecutando.set(false);
      },
      error: error => this.manejarErrorAbrirSesion(error)
    }));
  }

  cerrarSesion(): void {
    const sesion = this.sesionActual();
    if (!sesion || this.ejecutando()) {
      return;
    }

    this.pedirConfirmacion({
      tipo: 'danger',
      titulo: 'Cerrar ventanilla',
      mensaje: 'No podras seguir llamando tickets con esta sesion. Puedes abrir una nueva ventanilla despues.',
      textoConfirmar: 'Cerrar ventanilla',
      accionConfirmar: () => this.ejecutar(() => this.operacionService.cerrarSesion(sesion.counterSessionId).subscribe({
        next: () => {
          this.sesionCerradaRemota.set(false);
          this.limpiarSesionLocal();
          this.mensaje.set('Sesion de modulo cerrada.');
          this.ejecutando.set(false);
        },
        error: error => this.manejarError(error)
      }))
    });
  }

  llamarSiguiente(): void {
    const sesion = this.sesionActual();
    const filaPausada = this.filaLlamadoPausada();
    if (!sesion || this.ventanillaPausada() || this.ejecutando()) {
      return;
    }

    if (filaPausada) {
      this.mensaje.set(`La fila ${filaPausada.queueName} esta pausada. Reanudala o selecciona otra fila.`);
      return;
    }

    this.ejecutar(() => this.operacionService.llamarSiguiente(sesion.counterSessionId, {
      queueId: this.normalizarNumero(this.llamadaForm.controls.queueId.value)
    }).subscribe({
      next: ticket => {
        this.aplicarUltimoTicket(ticket);
        this.mensaje.set(ticket.hasTicket ? 'Ticket llamado.' : ticket.message ?? 'No hay tickets en espera.');
        this.ejecutando.set(false);
      },
      error: error => this.manejarError(error)
    }));
  }

  rellamarTicket(): void {
    const sesion = this.sesionActual();
    const ticketActual = this.ultimoTicket();
    const ticketId = ticketActual?.ticketId;
    if (!sesion || !ticketActual?.hasTicket || !ticketId || this.ejecutando()) {
      return;
    }

    this.ejecutar(() => this.operacionService.rellamarTicket(sesion.counterSessionId, {
      ticketId
    }).subscribe({
      next: ticket => {
        const codigo = ticket.issuedCode ?? ticketActual.issuedCode ?? 'seleccionado';
        const intento = ticket.callAttempt ? ` Intento ${ticket.callAttempt}.` : '';
        this.aplicarUltimoTicket(ticket);
        this.mensaje.set(`Ticket ${codigo} llamado nuevamente.${intento}`);
        this.ejecutando.set(false);
      },
      error: error => this.manejarError(error)
    }));
  }

  iniciarAtencionTicketActual(): void {
    const datos = this.obtenerContextoTicketActual();
    if (!datos || this.ejecutando() || this.ticketCerradoActual()) {
      return;
    }

    this.ejecutarAccionTicket(
      this.operacionService.iniciarAtencionTicket(datos.ticketId, {
        counterSessionId: datos.sesion.counterSessionId
      }),
      'Atencion iniciada.'
    );
  }

  completarTicketActual(): void {
    const datos = this.obtenerContextoTicketActual();
    if (!datos || this.ejecutando() || !this.ticketEnAtencion() || this.ticketCerradoActual()) {
      return;
    }

    this.ejecutarAccionTicket(
      this.operacionService.completarTicket(datos.ticketId, {
        counterSessionId: datos.sesion.counterSessionId,
        notes: this.normalizarTexto(this.accionTicketForm.controls.notes.value)
      }),
      'Atencion finalizada.'
    );
  }

  marcarAusenteActual(): void {
    const datos = this.obtenerContextoTicketActual();
    if (!datos || this.ejecutando() || this.ticketCerradoActual()) {
      return;
    }

    this.pedirConfirmacion({
      tipo: 'warning',
      titulo: 'Marcar ticket ausente',
      mensaje: 'El ticket saldra del flujo de atencion y quedara registrado como no presentado.',
      textoConfirmar: 'Marcar ausente',
      accionConfirmar: () => this.ejecutarAccionTicket(
        this.operacionService.marcarNoShow(datos.ticketId, {
          counterSessionId: datos.sesion.counterSessionId,
          reason: this.normalizarTexto(this.accionTicketForm.controls.notes.value)
        }),
        'Ticket marcado como ausente.'
      )
    });
  }

  cancelarTicketActual(): void {
    const datos = this.obtenerContextoTicketActual();
    if (!datos || this.ejecutando() || this.ticketCerradoActual()) {
      return;
    }

    this.pedirConfirmacion({
      tipo: 'danger',
      titulo: 'Cancelar ticket',
      mensaje: 'Esta accion sacara el ticket del flujo de atencion actual.',
      textoConfirmar: 'Cancelar ticket',
      accionConfirmar: () => this.ejecutarAccionTicket(
        this.operacionService.cancelarTicket(datos.ticketId, {
          branchId: datos.sesion.branchId,
          reason: this.normalizarTexto(this.accionTicketForm.controls.notes.value)
        }),
        'Ticket cancelado.'
      )
    });
  }

  abrirDerivacionTicketActual(): void {
    const datos = this.obtenerContextoTicketActual();
    if (!datos || this.ejecutando()) {
      return;
    }

    if (!this.estadoTicketActual()) {
      this.cargarDetalleTicketActual(datos.ticketId);
    }

    this.derivacionForm.reset({
      toQueueServiceId: '',
      reason: this.accionTicketForm.controls.notes.value ?? ''
    });
    this.cargarDestinosTransferencia(datos.sesion.branchId);
    this.modalDerivacionAbierto.set(true);
  }

  cerrarModalDerivacion(): void {
    if (this.ejecutando()) {
      return;
    }

    this.modalDerivacionAbierto.set(false);
  }

  transferirTicketActual(): void {
    const datos = this.obtenerContextoTicketActual();
    if (!datos || this.ejecutando()) {
      return;
    }

    if (this.derivacionForm.invalid) {
      this.derivacionForm.markAllAsTouched();
      return;
    }

    const toQueueServiceId = this.normalizarNumero(this.derivacionForm.controls.toQueueServiceId.value);
    if (!toQueueServiceId) {
      this.derivacionForm.controls.toQueueServiceId.markAsTouched();
      return;
    }

    const ticket = this.estadoTicketActual();
    const destino = this.destinosTransferencia().find(item => item.queueServiceId === toQueueServiceId);
    if (ticket && destino && destino.queueId === ticket.queueId && destino.serviceId === ticket.serviceId) {
      this.mostrarErrorModal('Destino no valido', ['El destino debe ser distinto a la fila y servicio actuales.']);
      return;
    }

    this.ejecutar(() => this.operacionService.transferirTicket(datos.ticketId, {
      branchId: datos.sesion.branchId,
      toQueueServiceId,
      reason: this.normalizarTexto(this.derivacionForm.controls.reason.value)
    }).subscribe({
      next: resultado => {
        const codigo = resultado.ticket.issuedCode;
        this.modalDerivacionAbierto.set(false);
        this.derivacionForm.reset({
          toQueueServiceId: '',
          reason: ''
        });
        this.aplicarUltimoTicket(null);
        this.mensaje.set(`Ticket ${codigo} derivado a ${resultado.toQueueName} - ${resultado.toServiceName}.`);
        this.ejecutando.set(false);
      },
      error: error => this.manejarError(error)
    }));
  }

  pausarSesion(): void {
    const sesion = this.sesionActual();
    if (!sesion || this.pausaSesionForm.invalid || this.ejecutando()) {
      this.pausaSesionForm.markAllAsTouched();
      return;
    }

    this.pedirConfirmacion({
      tipo: 'warning',
      titulo: 'Pausar ventanilla',
      mensaje: 'Mientras este pausada no se deberian llamar nuevos tickets desde esta ventanilla.',
      textoConfirmar: 'Pausar ventanilla',
      accionConfirmar: () => this.ejecutar(() => this.operacionService.pausarSesion(sesion.counterSessionId, {
        pauseReasonId: this.normalizarNumero(this.pausaSesionForm.controls.pauseReasonId.value) ?? 0,
        notes: this.normalizarTexto(this.pausaSesionForm.controls.notes.value)
      }).subscribe({
        next: () => {
          this.aplicarPausaSesion(true);
          this.programarCargaEstadoOperativo(sesion.branchId);
          this.mensaje.set('Ventanilla pausada.');
          this.ejecutando.set(false);
        },
        error: error => this.manejarError(error)
      }))
    });
  }

  reanudarSesion(): void {
    const sesion = this.sesionActual();
    if (!sesion || this.ejecutando()) {
      return;
    }

    this.ejecutar(() => this.operacionService.reanudarSesion(sesion.counterSessionId).subscribe({
      next: () => {
        this.aplicarPausaSesion(false);
        this.programarCargaEstadoOperativo(sesion.branchId);
        this.mensaje.set('Atencion reanudada.');
        this.ejecutando.set(false);
      },
      error: error => this.manejarError(error)
    }));
  }

  etiquetaOpcion(opciones: SelectOptionDTO[], valor: number | string | null | undefined): string {
    return opciones.find(opcion => String(opcion.value) === String(valor))?.label ?? '-';
  }

  sesionControl(nombre: string): FormControl {
    return this.sesionForm.get(nombre) as FormControl;
  }

  pausaControl(nombre: string): FormControl {
    return this.pausaSesionForm.get(nombre) as FormControl;
  }

  derivacionControl(nombre: string): FormControl {
    return this.derivacionForm.get(nombre) as FormControl;
  }

  logoutUsuario(): void {
    this.pedirConfirmacion({
      tipo: 'warning',
      titulo: 'Cerrar sesion',
      mensaje: 'Se cerrara tu sesion de usuario y volveras a la pantalla de ingreso.',
      textoConfirmar: 'Cerrar sesion',
      accionConfirmar: () => this.seguridadService.cerrarSesion().subscribe({
        next: () => void this.router.navigate(['/login']),
        error: () => void this.router.navigate(['/login'])
      })
    });
  }

  tiempoEspera(ticket: TicketLlamadoDTO): string {
    const inicio = this.fechaValida(ticket.issuedAt);
    const fin = this.fechaValida(ticket.firstCalledAt ?? ticket.calledAt);
    if (!inicio || !fin) {
      return 'No registrado';
    }

    const minutos = Math.max(0, Math.round((fin.getTime() - inicio.getTime()) / 60000));
    if (minutos < 1) {
      return 'Menos de 1 min';
    }

    return `${minutos} min`;
  }

  destinoTransferenciaSeleccionado(): QueueServiceSelectOptionDTO | null {
    const queueServiceId = this.normalizarNumero(this.derivacionForm.controls.toQueueServiceId.value);
    if (!queueServiceId) {
      return null;
    }

    return this.destinosTransferencia().find(destino => destino.queueServiceId === queueServiceId) ?? null;
  }

  descripcionEventoTimeline(evento: TicketTimelineEventDTO): string {
    const descripcion = evento.description?.trim();
    if (descripcion) {
      return descripcion;
    }

    if (evento.eventType === 'STATUS' && evento.newStatusName) {
      return evento.oldStatusName
        ? `${evento.oldStatusName} -> ${evento.newStatusName}`
        : evento.newStatusName;
    }

    if (evento.eventType === 'TRANSFER') {
      const origen = [evento.fromQueueName, evento.fromServiceName].filter(Boolean).join(' - ');
      const destino = [evento.toQueueName, evento.toServiceName].filter(Boolean).join(' - ');
      return origen && destino ? `${origen} -> ${destino}` : destino || origen || 'Transferencia registrada';
    }

    if ((evento.eventType === 'CALL' || evento.eventType === 'RECALL') && evento.counterName) {
      const intento = evento.callAttempt ? ` intento ${evento.callAttempt}` : '';
      return `${evento.counterName}${intento}`;
    }

    return 'Evento registrado';
  }

  detalleEventoTimeline(evento: TicketTimelineEventDTO): string | null {
    const detalles = [
      evento.staffDisplayName ? `Funcionario: ${evento.staffDisplayName}` : null,
      evento.reason ? `Motivo: ${evento.reason}` : null,
      evento.counterName ? `Ventanilla: ${evento.counterName}` : null
    ].filter((detalle): detalle is string => Boolean(detalle));

    return detalles.length ? detalles.join(' | ') : null;
  }

  confirmarModalAtencion(): void {
    const modal = this.modalAtencion();
    this.modalAtencion.set(null);
    modal?.accionConfirmar?.();
  }

  cancelarModalAtencion(): void {
    this.modalAtencion.set(null);
  }

  cerrarModalAtencion(): void {
    this.modalAtencion.set(null);
  }

  private cargarOpcionesIniciales(): void {
    this.cargando.set(true);
    forkJoin({
      sucursales: this.operacionService.obtenerSucursales(),
      motivosSesion: this.operacionService.obtenerMotivosPausa('COUNTER_SESSION')
    }).subscribe({
      next: opciones => {
        this.sucursales.set(opciones.sucursales);
        this.motivosPausaSesion.set(opciones.motivosSesion);
        this.cargando.set(false);

        const sesion = this.sesionActual();
        if (sesion) {
          this.sesionForm.patchValue({
            branchId: String(sesion.branchId),
            counterId: String(sesion.counterId)
          });
          this.sincronizarRealtimeSesion(sesion.branchId);
          this.programarCargaEstadoOperativo(sesion.branchId);
        } else {
          this.recuperarSesionActivaRemota(null);
        }
      },
      error: error => {
        const errores = extraerErrores(error);
        this.errores.set(errores);
        this.mostrarErrorModal('No se pudieron cargar los datos iniciales', errores);
        this.cargando.set(false);
      }
    });
  }

  private cargarOpcionesSesion(branchId: number | null): void {
    forkJoin({
      modulos: this.operacionService.obtenerModulos(branchId),
      filas: this.operacionService.obtenerFilas(branchId)
    }).subscribe({
      next: opciones => {
        this.modulosSesion.set(opciones.modulos);
        this.filasSesion.set(opciones.filas);
      },
      error: error => {
        const errores = extraerErrores(error);
        this.errores.set(errores);
        this.mostrarErrorModal('No se pudieron cargar las opciones de ventanilla', errores);
      }
    });
  }

  private aplicarSedePredeterminada(): void {
    if (!this.seguridadService.debePreseleccionarSede()) {
      return;
    }

    const branchId = this.seguridadService.valorSedePredeterminada();
    this.sesionForm.patchValue({ branchId });
  }

  private cargarDestinosTransferencia(branchId: number | null): void {
    if (!branchId) {
      this.destinosTransferencia.set([]);
      return;
    }

    this.cargandoDestinosTransferencia.set(true);
    this.operacionService.obtenerDestinosDerivacion(branchId).subscribe({
      next: destinos => {
        this.destinosTransferencia.set(destinos);
        this.cargandoDestinosTransferencia.set(false);
      },
      error: error => {
        const errores = extraerErrores(error);
        this.destinosTransferencia.set([]);
        this.errores.set(errores);
        this.mostrarErrorModal('No se pudieron cargar los destinos de derivacion', errores);
        this.cargandoDestinosTransferencia.set(false);
      }
    });
  }

  private cargarEstadoOperativo(branchId: number | null): void {
    if (!branchId || !this.puedeAdministrarFilas()) {
      return;
    }

    this.operacionService.obtenerMonitoreoOperativo({
      branchId,
      stuckWaitingMinutes: 30,
      stuckCalledMinutes: 10,
      stuckInServiceMinutes: 45,
      deviceOfflineMinutes: 15,
      longSessionHours: 8,
      recentEventsHours: 24
    }).subscribe({
      next: resumen => {
        this.aplicarPausasDesdeMonitoreo(branchId, resumen.queuePauses.queues);
        this.sincronizarSesionDesdeMonitoreo(resumen.counterSessions.sessions);
      },
      error: () => undefined
    });
  }

  private programarCargaEstadoOperativo(branchId: number | null): void {
    if (this.estadoOperativoTimer) {
      clearTimeout(this.estadoOperativoTimer);
    }

    this.estadoOperativoTimer = setTimeout(() => {
      this.estadoOperativoTimer = null;
      this.cargarEstadoOperativo(branchId);
    }, 500);
  }

  private aplicarPausasDesdeMonitoreo(branchId: number, filas: QueuePauseMonitoringItemDTO[]): void {
    const clavesSede = new Set(filas.map(fila => this.llaveFilaPausada(fila.branchId, fila.queueId)));
    this.filasPausadas.update(actual => {
      const siguiente = new Map(actual);
      for (const key of Array.from(siguiente.keys())) {
        const [branchIdKey] = key.split(':').map(Number);
        if (branchIdKey === branchId && !clavesSede.has(key)) {
          siguiente.delete(key);
        }
      }

      filas.forEach(fila => {
        siguiente.set(this.llaveFilaPausada(fila.branchId, fila.queueId), {
          branchId: fila.branchId,
          queueId: fila.queueId,
          queueName: fila.queueName,
          pauseReasonName: fila.pauseReasonName,
          pausedAt: fila.pausedAt,
          pausedByStaffName: null,
          notes: fila.notes
        });
      });

      return siguiente;
    });
  }

  private sincronizarSesionDesdeMonitoreo(sesiones: CounterSessionMonitoringItemDTO[]): void {
    const sesion = this.sesionActual();
    if (!sesion) {
      return;
    }

    const activa = sesiones.find(item => item.counterSessionId === sesion.counterSessionId);
    if (!activa) {
      this.recuperarSesionCerradaRemota('La sesion guardada ya no esta activa en supervision.');
      return;
    }

    this.aplicarPausaSesion(activa.isPaused);
  }

  private ejecutar(accion: () => void): void {
    this.errores.set([]);
    this.mensaje.set(null);
    this.ejecutando.set(true);
    accion();
  }

  private manejarErrorAbrirSesion(error: unknown): void {
    if (!this.esErrorSesionActivaStaff(error)) {
      this.manejarError(error);
      return;
    }

    this.recuperarSesionActivaRemota(
      'Ya tenias una ventanilla abierta. La recupere para continuar desde la sesion activa.',
      error);
  }

  private manejarError(error: unknown): void {
    const sesionInvalida = esErrorSesionModuloInvalida(error);
    const errores = sesionInvalida
      ? ['La sesion de ventanilla ya no existe o fue cerrada desde supervision. Abre una nueva sesion de modulo.']
      : extraerErrores(error);

    if (sesionInvalida) {
      this.sesionCerradaRemota.set(true);
      this.limpiarSesionLocal();
    }

    this.errores.set(errores);
    this.mostrarErrorModal('No se pudo completar la accion', errores);
    this.ejecutando.set(false);
  }

  private recuperarSesionActivaRemota(mensajeRecuperacion: string | null, errorOriginal?: unknown): void {
    this.operacionService.obtenerSesionActual().subscribe({
      next: sesion => {
        if (sesion) {
          const ultimoTicketSesion = this.aplicarSesionActiva(sesion);
          this.mensaje.set(mensajeRecuperacion ?? (ultimoTicketSesion?.hasTicket
            ? `Ventanilla activa recuperada. Ultimo ticket: ${ultimoTicketSesion.issuedCode}.`
            : 'Ventanilla activa recuperada.'));
          this.ejecutando.set(false);
          this.cargando.set(false);
          return;
        }

        this.aplicarSedePredeterminada();
        this.ejecutando.set(false);
        this.cargando.set(false);

        if (errorOriginal) {
          this.manejarError(errorOriginal);
        }
      },
      error: error => {
        this.ejecutando.set(false);
        this.cargando.set(false);

        if (errorOriginal) {
          this.manejarError(errorOriginal);
          return;
        }

        const errores = extraerErrores(error);
        this.errores.set(errores);
        this.mostrarErrorModal('No se pudo recuperar la ventanilla activa', errores);
      }
    });
  }

  private pedirConfirmacion(configuracion: ModalAtencion): void {
    this.modalAtencion.set({
      ...configuracion,
      textoCancelar: configuracion.textoCancelar ?? 'Cancelar',
      mostrarCancelar: true
    });
  }

  private mostrarErrorModal(titulo: string, detalles: string[]): void {
    this.modalAtencion.set({
      tipo: 'error',
      titulo,
      mensaje: 'Revisa el detalle y vuelve a intentarlo.',
      detalles,
      textoConfirmar: 'Entendido'
    });
  }

  private guardarSesion(sesion: SesionModuloDTO): void {
    localStorage.setItem(this.llaveSesion, JSON.stringify(sesion));
  }

  private aplicarSesionActiva(sesion: SesionModuloDTO): TicketLlamadoDTO | null {
    const ultimoTicketSesion = sesion.latestCalledTicket ?? this.obtenerUltimoTicketGuardado(sesion);

    this.sesionCerradaRemota.set(false);
    this.sesionActual.set(sesion);
    this.sesionForm.patchValue({
      branchId: String(sesion.branchId),
      counterId: String(sesion.counterId)
    });
    this.aplicarPausaSesion(sesion.isPaused === true);
    this.aplicarUltimoTicket(ultimoTicketSesion ?? null);
    this.guardarSesion(sesion);
    this.sincronizarRealtimeSesion(sesion.branchId);
    this.cargarDestinosTransferencia(sesion.branchId);
    this.programarCargaEstadoOperativo(sesion.branchId);

    return ultimoTicketSesion ?? null;
  }

  private esErrorSesionActivaStaff(error: unknown): boolean {
    const texto = extraerErrores(error)
      .join(' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

    return texto.includes('counter_session_active_staff') ||
      texto.includes('ya tienes una ventanilla abierta');
  }

  private aplicarUltimoTicket(ticket: TicketLlamadoDTO | null): void {
    const ticketAnteriorId = this.ultimoTicket()?.ticketId;
    this.ultimoTicket.set(ticket);

    const sesion = this.sesionActual();
    if (!sesion || !ticket?.hasTicket || !ticket.ticketId) {
      this.estadoTicketActual.set(null);
      this.timelineTicketActual.set(null);
      this.cargandoTimelineTicketActual.set(false);
      this.modalDerivacionAbierto.set(false);
      this.limpiarUltimoTicketGuardado();
      return;
    }

    if (ticket.ticketId !== ticketAnteriorId) {
      this.estadoTicketActual.set(null);
      this.timelineTicketActual.set(null);
      this.accionTicketForm.reset({
        notes: ''
      });
    }

    const dato: UltimoTicketModuloGuardado = {
      counterSessionId: sesion.counterSessionId,
      ticket
    };

    localStorage.setItem(this.llaveUltimoTicket, JSON.stringify(dato));
    this.cargarDetalleTicketActual(ticket.ticketId);
    this.cargarTimelineTicketActual(ticket.ticketId);
  }

  private limpiarSesionLocal(): void {
    this.sesionActual.set(null);
    this.ultimoTicket.set(null);
    this.estadoTicketActual.set(null);
    this.timelineTicketActual.set(null);
    this.cargandoTimelineTicketActual.set(false);
    this.destinosTransferencia.set([]);
    this.modalDerivacionAbierto.set(false);
    this.ventanillaPausada.set(false);
    limpiarSesionModuloGuardada();
    localStorage.removeItem(this.llavePausaSesion);
    this.liberarRealtimeSesion();
  }

  private aplicarPausaSesion(estaPausada: boolean): void {
    this.ventanillaPausada.set(estaPausada);

    const sesion = this.sesionActual();
    if (!sesion) {
      localStorage.removeItem(this.llavePausaSesion);
      return;
    }

    localStorage.setItem(this.llavePausaSesion, JSON.stringify({
      counterSessionId: sesion.counterSessionId,
      paused: estaPausada
    }));
  }

  private obtenerSesionGuardada(): SesionModuloDTO | null {
    const valor = localStorage.getItem(this.llaveSesion);
    if (!valor) {
      return null;
    }

    try {
      const sesion = JSON.parse(valor) as SesionModuloDTO;
      if (!sesion?.counterSessionId || !sesion.branchId || !sesion.counterId) {
        limpiarSesionModuloGuardada();
        return null;
      }

      return sesion;
    } catch {
      limpiarSesionModuloGuardada();
      return null;
    }
  }

  private obtenerUltimoTicketGuardado(sesion: SesionModuloDTO | null): TicketLlamadoDTO | null {
    if (!sesion) {
      this.limpiarUltimoTicketGuardado();
      return null;
    }

    const valor = localStorage.getItem(this.llaveUltimoTicket);
    if (!valor) {
      return null;
    }

    try {
      const dato = JSON.parse(valor) as UltimoTicketModuloGuardado;
      if (
        dato?.counterSessionId !== sesion.counterSessionId ||
        !dato.ticket?.hasTicket ||
        !dato.ticket.ticketId
      ) {
        this.limpiarUltimoTicketGuardado();
        return null;
      }

      return dato.ticket;
    } catch {
      this.limpiarUltimoTicketGuardado();
      return null;
    }
  }

  private limpiarUltimoTicketGuardado(): void {
    localStorage.removeItem(this.llaveUltimoTicket);
  }

  private obtenerContextoTicketActual(): { sesion: SesionModuloDTO; ticketId: number } | null {
    const sesion = this.sesionActual();
    const ticketId = this.ultimoTicket()?.ticketId;
    if (!sesion || !ticketId || this.ventanillaPausada()) {
      return null;
    }

    return { sesion, ticketId };
  }

  private ejecutarAccionTicket(peticion: Observable<TicketEstadoWorkflowDTO>, textoExito: string): void {
    this.ejecutar(() => peticion.subscribe({
      next: ticket => {
        this.estadoTicketActual.set(ticket);
        this.cargarTimelineTicketActual(ticket.ticketId);
        this.accionTicketForm.patchValue({
          notes: ''
        });
        this.mensaje.set(textoExito);
        this.ejecutando.set(false);
      },
      error: error => this.manejarError(error)
    }));
  }

  private cargarDetalleTicketActual(ticketId: number): void {
    this.operacionService.obtenerTicket(ticketId).subscribe({
      next: ticket => {
        const actual = this.ultimoTicket();
        if (actual?.ticketId === ticket.ticketId) {
          this.estadoTicketActual.set(ticket);
        }
      },
      error: error => {
        const errores = extraerErrores(error);
        this.errores.set(errores);
      }
    });
  }

  private cargarTimelineTicketActual(ticketId: number): void {
    this.cargandoTimelineTicketActual.set(true);
    this.operacionService.obtenerTimelineTicket(ticketId).subscribe({
      next: timeline => {
        const actual = this.ultimoTicket();
        if (actual?.ticketId === timeline.ticket.ticketId) {
          this.timelineTicketActual.set(timeline);
        }
        this.cargandoTimelineTicketActual.set(false);
      },
      error: error => {
        const actual = this.ultimoTicket();
        if (actual?.ticketId === ticketId) {
          this.timelineTicketActual.set(null);
        }
        this.errores.set(extraerErrores(error));
        this.cargandoTimelineTicketActual.set(false);
      }
    });
  }

  private obtenerPausaGuardada(sesion: SesionModuloDTO | null): boolean {
    if (!sesion) {
      localStorage.removeItem(this.llavePausaSesion);
      return false;
    }

    const valor = localStorage.getItem(this.llavePausaSesion);
    if (!valor) {
      return false;
    }

    try {
      const dato = JSON.parse(valor) as { counterSessionId?: number; paused?: boolean };
      return dato.counterSessionId === sesion.counterSessionId && dato.paused === true;
    } catch {
      localStorage.removeItem(this.llavePausaSesion);
      return false;
    }
  }

  private aplicarSesionAbiertaRealtime(evento: CounterSessionOpenedRealtimeDTO): void {
    const sesion = this.sesionActual();
    if (sesion && evento.branchId === sesion.branchId) {
      this.programarCargaEstadoOperativo(sesion.branchId);
    }
  }

  private aplicarSesionCerradaRealtime(evento: CounterSessionClosedRealtimeDTO): void {
    const sesion = this.sesionActual();
    if (!sesion || evento.counterSessionId !== sesion.counterSessionId) {
      if (sesion && evento.branchId === sesion.branchId) {
        this.programarCargaEstadoOperativo(sesion.branchId);
      }
      return;
    }

    this.recuperarSesionCerradaRemota('La ventanilla fue cerrada desde supervision.');
  }

  private aplicarSesionPausadaRealtime(evento: CounterSessionPausedRealtimeDTO): void {
    const sesion = this.sesionActual();
    if (!sesion || evento.counterSessionId !== sesion.counterSessionId) {
      return;
    }

    this.aplicarPausaSesion(true);
    this.mensaje.set(`Ventanilla pausada por realtime: ${evento.pauseReasonName}.`);
  }

  private aplicarSesionReanudadaRealtime(evento: CounterSessionResumedRealtimeDTO): void {
    const sesion = this.sesionActual();
    if (!sesion || evento.counterSessionId !== sesion.counterSessionId) {
      return;
    }

    this.aplicarPausaSesion(false);
    this.mensaje.set('Ventanilla reanudada por realtime.');
  }

  private aplicarFilaPausadaRealtime(evento: QueuePausedRealtimeDTO): void {
    this.registrarFilaPausadaLocal({
      branchId: evento.branchId,
      queueId: evento.queueId,
      queueName: evento.queueName,
      pauseReasonName: evento.pauseReasonName,
      pausedAt: evento.pausedAt,
      pausedByStaffName: evento.pausedByStaffName,
      notes: evento.notes
    });

    if (this.eventoFilaAfectaVista(evento.branchId, evento.queueId)) {
      this.mensaje.set(`Fila ${evento.queueName} pausada: ${evento.pauseReasonName}.`);
    }
  }

  private aplicarFilaReanudadaRealtime(evento: QueueResumedRealtimeDTO): void {
    this.quitarFilaPausada(evento.branchId, evento.queueId);

    if (this.eventoFilaAfectaVista(evento.branchId, evento.queueId)) {
      this.mensaje.set(`Fila ${evento.queueName} reanudada.`);
    }
  }

  private recuperarSesionCerradaRemota(mensaje: string): void {
    this.sesionCerradaRemota.set(true);
    this.limpiarSesionLocal();
    this.mensaje.set(mensaje);
    this.mostrarErrorModal('Ventanilla cerrada', [
      mensaje,
      'La sesion local fue limpiada para evitar operar sobre una ventanilla cerrada.'
    ]);
  }

  private registrarFilaPausadaLocal(fila: FilaPausadaOperacion): void {
    if (!fila.branchId || !fila.queueId) {
      return;
    }

    this.filasPausadas.update(actual => {
      const siguiente = new Map(actual);
      siguiente.set(this.llaveFilaPausada(fila.branchId, fila.queueId), fila);
      return siguiente;
    });
  }

  private quitarFilaPausada(branchId: number, queueId: number): void {
    this.filasPausadas.update(actual => {
      const siguiente = new Map(actual);
      siguiente.delete(this.llaveFilaPausada(branchId, queueId));
      return siguiente;
    });
  }

  private obtenerFilaPausada(branchId: number, queueId: number): FilaPausadaOperacion | null {
    return this.filasPausadas().get(this.llaveFilaPausada(branchId, queueId)) ?? null;
  }

  private llaveFilaPausada(branchId: number, queueId: number): string {
    return `${branchId}:${queueId}`;
  }

  private eventoFilaAfectaVista(branchId: number, queueId: number): boolean {
    const sesion = this.sesionActual();

    return Boolean(
      (sesion?.branchId === branchId &&
        (!this.queueIdLlamadoSeleccionada() || this.queueIdLlamadoSeleccionada() === queueId))
    );
  }

  private aplicarTicketLlamadoRealtime(evento: TicketCalledRealtimeDTO): void {
    const sesion = this.sesionActual();
    if (!sesion || evento.counterSessionId !== sesion.counterSessionId) {
      return;
    }

    this.aplicarUltimoTicket({
      hasTicket: true,
      ticketId: evento.ticketId,
      issuedCode: evento.issuedCode,
      queueName: evento.queueName,
      serviceName: evento.serviceName,
      counterName: evento.counterName,
      firstCalledAt: evento.firstCalledAt ?? evento.calledAt,
      message: null,
      ticketCallId: evento.ticketCallId,
      callAttempt: evento.callAttempt,
      callType: evento.callType,
      calledAt: evento.calledAt
    });
    const intento = evento.callAttempt > 1 ? ` Intento ${evento.callAttempt}.` : '';
    const accion = evento.callType === 'RECALL' ? 'rellamado' : 'recibido por realtime';
    this.mensaje.set(`Ticket ${evento.issuedCode} ${accion}.${intento}`);
  }

  private aplicarTicketActualizadoRealtime(evento: TicketUpdatedRealtimeDTO): void {
    const sesion = this.sesionActual();
    const ticket = this.ultimoTicket();
    if (!sesion || !ticket?.ticketId || evento.branchId !== sesion.branchId || evento.ticketId !== ticket.ticketId) {
      return;
    }

    this.mensaje.set(`Ticket ${evento.issuedCode} actualizado a ${evento.currentStatusName}.`);
    this.cargarDetalleTicketActual(ticket.ticketId);
    this.cargarTimelineTicketActual(ticket.ticketId);
  }

  private sincronizarRealtimeSesion(branchId: number | null): void {
    const sede = branchId && branchId > 0 ? branchId : null;
    if (this.sedeRealtimeActual === sede) {
      return;
    }

    const sedeAnterior = this.sedeRealtimeActual;
    this.sedeRealtimeActual = sede;

    if (sedeAnterior) {
      void this.turnosRealtimeService.salirSede(sedeAnterior).catch(error => this.manejarErrorRealtime(error));
    }

    if (sede) {
      void this.turnosRealtimeService.unirSede(sede).catch(error => this.manejarErrorRealtime(error));
    }
  }

  private liberarRealtimeSesion(): void {
    const sede = this.sedeRealtimeActual;
    this.sedeRealtimeActual = null;

    if (sede) {
      void this.turnosRealtimeService.salirSede(sede).catch(error => this.manejarErrorRealtime(error));
    }
  }

  private manejarErrorRealtime(error: unknown): void {
    const mensaje = error instanceof Error ? error.message : 'No se pudo conectar con realtime.';
    this.mensaje.set(`Realtime no disponible: ${mensaje}`);
  }

  private normalizarNumero(valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }

    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
  }

  private normalizarTexto(valor: unknown): string | null {
    if (typeof valor !== 'string') {
      return null;
    }

    const texto = valor.trim();
    return texto ? texto : null;
  }

  private fechaValida(valor: string | null | undefined): Date | null {
    if (!valor) {
      return null;
    }

    const fecha = new Date(valor);
    return Number.isFinite(fecha.getTime()) ? fecha : null;
  }
}
