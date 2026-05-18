import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, Subscription, forkJoin } from 'rxjs';
import {
  ModalMensaje,
  ModalMensajeTipo
} from '../../compartidos/componentes/modal-mensaje/modal-mensaje';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { SelectBuscador } from '../../compartidos/componentes/select-buscador/select-buscador';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import {
  CounterSessionClosedRealtimeDTO,
  CounterSessionOpenedRealtimeDTO,
  CounterSessionPausedRealtimeDTO,
  CounterSessionResumedRealtimeDTO,
  QueuePausedRealtimeDTO,
  QueueResumedRealtimeDTO,
  TicketCalledRealtimeDTO,
  TicketIssuedRealtimeDTO,
  TicketTransferredRealtimeDTO,
  TicketUpdatedRealtimeDTO
} from '../../realtime/realtime';
import { TurnosRealtimeService } from '../../realtime/turnos-realtime.service';
import { rolesOperacion } from '../../seguridad/seguridad';
import { SeguridadService } from '../../seguridad/seguridad.service';
import {
  LLAVE_SESION_MODULO,
  QueueServiceSelectOptionDTO,
  SelectOptionDTO,
  SesionActivaDTO,
  SesionModuloDTO,
  TicketEmitidoDTO,
  TicketEsperaDTO,
  TicketEstadoWorkflowDTO,
  TicketReportQuery,
  TicketTimelineDTO,
  TicketTimelineEventDTO,
  TicketMetricaDTO,
  esErrorSesionModuloInvalida,
  limpiarSesionModuloGuardada
} from '../operacion';
import { OperacionService } from '../operacion.service';

interface ModalTickets {
  tipo: ModalMensajeTipo;
  titulo: string;
  mensaje: string;
  detalles?: string[];
  textoConfirmar?: string;
  textoCancelar?: string;
  mostrarCancelar?: boolean;
  accionConfirmar?: () => void;
}

interface TicketLookupOption {
  codigo: string;
  descripcion: string;
}

interface DisponibilidadInicioTicket {
  puede: boolean;
  textoBoton: string;
  motivo: string | null;
}

type VistaTickets = 'EMITIR' | 'BANDEJA' | 'SESIONES' | 'HISTORICO';

@Component({
  selector: 'app-tickets',
  imports: [DatePipe, ReactiveFormsModule, MostrarErrores, ModalMensaje, SelectBuscador],
  templateUrl: './tickets.html',
  styleUrl: './tickets.css'
})
export class Tickets implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private turnosRealtimeService = inject(TurnosRealtimeService);
  private seguridadService = inject(SeguridadService);
  private subscription = new Subscription();
  private sedesRealtimeActuales = new Set<number>();
  private ticketsRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private sesionesRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  sucursales = signal<SelectOptionDTO[]>([]);
  filasEspera = signal<SelectOptionDTO[]>([]);
  filasMetricas = signal<SelectOptionDTO[]>([]);
  servicios = signal<SelectOptionDTO[]>([]);
  destinosEmision = signal<QueueServiceSelectOptionDTO[]>([]);
  destinosTransferencia = signal<QueueServiceSelectOptionDTO[]>([]);
  prioridades = signal<SelectOptionDTO[]>([]);
  estados = signal<SelectOptionDTO[]>([]);
  origenes = signal<SelectOptionDTO[]>([]);
  funcionariosMetricas = signal<SelectOptionDTO[]>([]);
  ticketsEspera = signal<TicketEsperaDTO[]>([]);
  metricas = signal<TicketMetricaDTO[]>([]);
  ticketEmitidoRecepcion = signal<TicketEmitidoDTO | null>(null);
  detalle = signal<TicketEstadoWorkflowDTO | null>(null);
  timeline = signal<TicketTimelineDTO | null>(null);
  sesionesActivas = signal<SesionActivaDTO[]>([]);
  sesionModulo = signal<SesionModuloDTO | null>(this.obtenerSesionModulo());
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  modalTickets = signal<ModalTickets | null>(null);
  cargandoOpciones = signal(false);
  cargandoDestinosEmision = signal(false);
  cargandoEspera = signal(false);
  cargandoMetricas = signal(false);
  exportandoMetricas = signal(false);
  cargandoDetalle = signal(false);
  cargandoTimeline = signal(false);
  cargandoSesionesActivas = signal(false);
  cargandoDestinosTransferencia = signal(false);
  ejecutando = signal(false);
  emitiendoRecepcion = signal(false);

  paginaEspera = signal(1);
  totalEspera = signal(0);
  paginasEspera = signal(0);
  paginaMetricas = signal(1);
  totalMetricas = signal(0);
  paginasMetricas = signal(0);
  vistaActiva = signal<VistaTickets>('BANDEJA');
  readonly pageSize = 20;

  puedeEmitirRecepcion = computed(() => this.seguridadService.tieneAlgunRol(rolesOperacion));
  puedeGestionarSesiones = computed(() => this.seguridadService.tieneAlgunRol(rolesOperacion));
  puedeExportarMetricas = computed(() => this.seguridadService.tieneAlgunRol(rolesOperacion));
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
  sesionesAtencionOpciones = computed<SelectOptionDTO[]>(() => {
    const opciones: SelectOptionDTO[] = [];
    const ids = new Set<number>();
    const sesionLocal = this.sesionModulo();

    if (sesionLocal?.counterSessionId) {
      opciones.push({
        value: sesionLocal.counterSessionId,
        label: this.descripcionSesionLocal(sesionLocal)
      });
      ids.add(sesionLocal.counterSessionId);
    }

    this.sesionesActivas().forEach(sesion => {
      if (ids.has(sesion.counterSessionId)) {
        return;
      }

      opciones.push({
        value: sesion.counterSessionId,
        label: this.descripcionSesionActiva(sesion)
      });
    });

    return opciones;
  });
  sedeContexto = computed(() => {
    const branchId = this.normalizarNumero(this.emisionForm.controls.branchId.value) ??
      this.normalizarNumero(this.accionForm.controls.branchId.value) ??
      this.normalizarNumero(this.filtrosEsperaForm.controls.branchId.value) ??
      this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value) ??
      this.sesionModulo()?.branchId ??
      null;

    return branchId ? this.etiquetaOpcion(this.sucursales(), branchId) : 'Todas las sedes';
  });
  sesionContexto = computed(() => {
    const sesion = this.sesionAccionSeleccionada();
    if (sesion) {
      return `${sesion.counterName} - ${sesion.staffDisplayName}`;
    }

    const local = this.sesionModulo();
    return local ? this.descripcionSesionLocal(local) : 'Sin ventanilla seleccionada';
  });

  destinosTransferenciaDisponibles = computed(() => {
    const ticket = this.detalle();
    return this.destinosTransferencia().filter(destino =>
      !ticket || destino.queueId !== ticket.queueId || destino.serviceId !== ticket.serviceId
    );
  });
  opcionesTicketBusqueda = computed(() => {
    const opciones = new Map<string, TicketLookupOption>();

    this.ticketsEspera().forEach(ticket => this.agregarOpcionTicketBusqueda(
      opciones,
      ticket.issuedCode,
      `${ticket.issuedCode} - ${ticket.queueName} / ${ticket.serviceName}`
    ));

    this.metricas().forEach(ticket => this.agregarOpcionTicketBusqueda(
      opciones,
      ticket.issuedCode,
      `${ticket.issuedCode} - ${ticket.branchName} / ${ticket.statusName}`
    ));

    const detalle = this.detalle();
    if (detalle) {
      this.agregarOpcionTicketBusqueda(opciones, detalle.issuedCode, `${detalle.issuedCode} - ticket seleccionado`);
    }

    const timeline = this.timeline()?.ticket;
    if (timeline) {
      this.agregarOpcionTicketBusqueda(
        opciones,
        timeline.issuedCode,
        `${timeline.issuedCode} - ${timeline.queueName} / ${timeline.serviceName}`
      );
    }

    return Array.from(opciones.values());
  });

  filtrosEsperaForm = this.fb.group({
    branchId: [''],
    queueId: [''],
    serviceId: [''],
    priorityId: [''],
    sourceId: ['']
  });

  emisionForm = this.fb.group({
    branchId: ['', [Validators.required]],
    queueServiceId: ['', [Validators.required]],
    priorityId: [''],
    customerName: ['', [Validators.required, Validators.maxLength(120)]],
    customerDocument: ['', [
      Validators.required,
      Validators.maxLength(30),
      Validators.pattern(/^[0-9A-Za-z-]+$/)
    ]]
  });

  filtrosMetricasForm = this.fb.group({
    branchId: [''],
    queueId: [''],
    serviceId: [''],
    priorityId: [''],
    sourceId: [''],
    statusId: [''],
    staffId: [''],
    ticketDateFrom: [this.fechaRelativa(-29)],
    ticketDateTo: [this.fechaRelativa(0)],
    search: ['']
  });

  detalleForm = this.fb.group({
    ticketCode: ['', [Validators.required]]
  });

  accionForm = this.fb.group({
    counterSessionId: [this.sesionModulo()?.counterSessionId ? String(this.sesionModulo()?.counterSessionId) : '', [Validators.required]],
    branchId: [this.sesionModulo()?.branchId ? String(this.sesionModulo()?.branchId) : '', [Validators.required]],
    toQueueServiceId: [''],
    notes: [''],
    reason: ['']
  });

  sesionesForm = this.fb.group({
    branchId: [this.sesionModulo()?.branchId ? String(this.sesionModulo()?.branchId) : ''],
    reason: ['']
  });

  ngOnInit(): void {
    this.registrarRealtime();

    const sesion = this.sesionModulo();
    if (sesion) {
      this.filtrosEsperaForm.patchValue({ branchId: String(sesion.branchId) }, { emitEvent: false });
      this.emisionForm.patchValue({ branchId: String(sesion.branchId) }, { emitEvent: false });
      this.filtrosMetricasForm.patchValue({ branchId: String(sesion.branchId) }, { emitEvent: false });
    }

    this.subscription.add(
      this.emisionForm.controls.branchId.valueChanges.subscribe(value => {
        this.emisionForm.controls.queueServiceId.setValue('');
        this.ticketEmitidoRecepcion.set(null);
        this.cargarDestinosEmision(this.normalizarNumero(value));
        this.sincronizarRealtimeSedes();
      })
    );

    this.subscription.add(
      this.emisionForm.controls.queueServiceId.valueChanges.subscribe(() => {
        this.ticketEmitidoRecepcion.set(null);
        this.sincronizarPrioridadEmision();
      })
    );

    this.subscription.add(
      this.filtrosEsperaForm.controls.branchId.valueChanges.subscribe(value => {
        this.filtrosEsperaForm.controls.queueId.setValue('');
        this.cargarFilasEspera(this.normalizarNumero(value));
        this.sincronizarRealtimeSedes();
      })
    );

    this.subscription.add(
      this.filtrosMetricasForm.controls.branchId.valueChanges.subscribe(value => {
        this.filtrosMetricasForm.controls.queueId.setValue('');
        this.filtrosMetricasForm.controls.staffId.setValue('');
        this.cargarFilasMetricas(this.normalizarNumero(value));
        this.cargarFuncionariosMetricas(this.normalizarNumero(value));
        this.sincronizarRealtimeSedes();
      })
    );

    this.subscription.add(
      this.accionForm.controls.branchId.valueChanges.subscribe(value => {
        this.accionForm.controls.toQueueServiceId.setValue('');
        const branchId = this.normalizarNumero(value);
        this.cargarDestinosTransferencia(branchId);
        this.sincronizarRealtimeSedes();
      })
    );

    this.subscription.add(
      this.accionForm.controls.counterSessionId.valueChanges.subscribe(value => {
        this.aplicarSucursalSesionSeleccionada(this.normalizarNumero(value));
      })
    );

    this.subscription.add(
      this.sesionesForm.controls.branchId.valueChanges.subscribe(() => {
        this.cargarSesionesActivas();
        this.sincronizarRealtimeSedes();
      })
    );

    this.cargarOpcionesIniciales();
  }

  ngOnDestroy(): void {
    this.liberarRealtimeSedes();
    this.subscription.unsubscribe();
    if (this.ticketsRefreshTimer) {
      clearTimeout(this.ticketsRefreshTimer);
    }
    if (this.sesionesRefreshTimer) {
      clearTimeout(this.sesionesRefreshTimer);
    }
  }

  buscarEspera(): void {
    this.paginaEspera.set(1);
    this.cargarTicketsEspera();
  }

  limpiarEspera(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosEsperaForm.reset({
      branchId,
      queueId: '',
      serviceId: '',
      priorityId: '',
      sourceId: ''
    });
    this.buscarEspera();
  }

  paginaAnteriorEspera(): void {
    if (this.paginaEspera() <= 1) {
      return;
    }

    this.paginaEspera.update(valor => valor - 1);
    this.cargarTicketsEspera();
  }

  paginaSiguienteEspera(): void {
    if (this.paginaEspera() >= this.paginasEspera()) {
      return;
    }

    this.paginaEspera.update(valor => valor + 1);
    this.cargarTicketsEspera();
  }

  buscarMetricas(): void {
    this.paginaMetricas.set(1);
    this.cargarMetricas();
  }

  limpiarMetricas(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosMetricasForm.reset({
      branchId,
      queueId: '',
      serviceId: '',
      priorityId: '',
      sourceId: '',
      statusId: '',
      staffId: '',
      ticketDateFrom: this.fechaRelativa(-29),
      ticketDateTo: this.fechaRelativa(0),
      search: ''
    });
    this.buscarMetricas();
  }

  emitirTicketRecepcion(): void {
    if (this.emisionForm.invalid) {
      this.emisionForm.markAllAsTouched();
      this.errores.set(['Completa sede, servicio, nombre y documento para emitir el ticket.']);
      return;
    }

    const branchId = this.normalizarNumero(this.emisionForm.controls.branchId.value);
    const queueServiceId = this.normalizarNumero(this.emisionForm.controls.queueServiceId.value);
    const customerName = this.normalizarTexto(this.emisionForm.controls.customerName.value);
    const customerDocument = this.normalizarDocumento(this.emisionForm.controls.customerDocument.value);
    const destino = this.destinoEmisionSeleccionado();
    const priorityId = destino?.allowPriority
      ? this.normalizarNumero(this.emisionForm.controls.priorityId.value)
      : null;

    if (!branchId || !queueServiceId || !customerName || !customerDocument) {
      this.errores.set(['Completa sede, servicio, nombre y documento para emitir el ticket.']);
      return;
    }

    if (!/^[0-9A-Z-]+$/.test(customerDocument)) {
      this.errores.set(['El documento solo puede incluir letras, numeros y guiones.']);
      this.emisionForm.controls.customerDocument.markAsTouched();
      return;
    }

    this.emitiendoRecepcion.set(true);
    this.errores.set([]);
    this.mensaje.set(null);
    this.ticketEmitidoRecepcion.set(null);

    this.operacionService.emitirTicketRecepcion({
      branchId,
      queueServiceId,
      priorityId,
      customerName,
      customerDocument,
      ticketDate: null
    }).subscribe({
      next: ticket => {
        this.ticketEmitidoRecepcion.set(ticket);
        this.mensaje.set(`Ticket ${ticket.issuedCode} emitido desde recepcion.`);
        this.emisionForm.patchValue({
          customerName: '',
          customerDocument: ''
        });
        this.emitiendoRecepcion.set(false);
        this.cargarTicketsEspera();
        this.cargarMetricas();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.emitiendoRecepcion.set(false);
      }
    });
  }

  limpiarEmisionRecepcion(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.emisionForm.reset({
      branchId,
      queueServiceId: '',
      priorityId: '',
      customerName: '',
      customerDocument: ''
    });
    this.ticketEmitidoRecepcion.set(null);
    this.errores.set([]);
    this.mensaje.set(null);
    this.cargarDestinosEmision(this.normalizarNumero(branchId));
  }

  verTicketEmitidoRecepcion(): void {
    const ticket = this.ticketEmitidoRecepcion();
    if (!ticket) {
      return;
    }

    this.seleccionarTicket(ticket.ticketId, ticket.issuedCode);
    this.cambiarVista('BANDEJA');
  }

  exportarHistoricoExcel(): void {
    if (this.exportandoMetricas()) {
      return;
    }

    this.exportandoMetricas.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.exportarReporteTickets(this.construirReporteHistoricoQuery(), 'excel').subscribe({
      next: blob => {
        this.descargarBlob(blob, `bandeja-tickets-${this.fechaRelativa(0)}.xls`);
        this.mensaje.set('Excel de la bandeja generado.');
        this.exportandoMetricas.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.exportandoMetricas.set(false);
      }
    });
  }

  paginaAnteriorMetricas(): void {
    if (this.paginaMetricas() <= 1) {
      return;
    }

    this.paginaMetricas.update(valor => valor - 1);
    this.cargarMetricas();
  }

  paginaSiguienteMetricas(): void {
    if (this.paginaMetricas() >= this.paginasMetricas()) {
      return;
    }

    this.paginaMetricas.update(valor => valor + 1);
    this.cargarMetricas();
  }

  buscarDetalle(): void {
    if (this.detalleForm.invalid) {
      this.detalleForm.markAllAsTouched();
      return;
    }

    const ticketCode = this.normalizarCodigoTicket(this.detalleForm.controls.ticketCode.value);
    if (!ticketCode) {
      return;
    }

    this.seleccionarTicketPorCodigo(ticketCode);
  }

  seleccionarTicket(ticketId: number, issuedCode?: string): void {
    if (issuedCode) {
      this.detalleForm.patchValue({ ticketCode: this.normalizarCodigoTicket(issuedCode) ?? issuedCode }, { emitEvent: false });
    }

    this.cargandoDetalle.set(true);
    this.timeline.set(null);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.obtenerTicket(ticketId).subscribe({
      next: ticket => {
        this.aplicarDetalle(ticket);
        this.cargarTimeline(ticket.ticketId);
        this.cargandoDetalle.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoDetalle.set(false);
      }
    });
  }

  seleccionarTicketPorCodigo(issuedCode: string): void {
    const branchId = this.obtenerBranchIdBusquedaTicket();
    this.cargandoDetalle.set(true);
    this.timeline.set(null);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.obtenerTicketPorCodigo(issuedCode, branchId).subscribe({
      next: ticket => {
        this.aplicarDetalle(ticket);
        this.cargarTimeline(ticket.ticketId);
        this.cargandoDetalle.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoDetalle.set(false);
      }
    });
  }

  usarSesionActual(): void {
    const sesion = this.obtenerSesionModulo();
    this.sesionModulo.set(sesion);
    this.accionForm.patchValue({
      counterSessionId: sesion?.counterSessionId ? String(sesion.counterSessionId) : '',
      branchId: sesion?.branchId ? String(sesion.branchId) : this.accionForm.controls.branchId.value
    });
  }

  iniciarServicio(ticket?: TicketEsperaDTO): void {
    if (ticket) {
      this.seleccionarTicket(ticket.ticketId, ticket.issuedCode);
      this.errores.set([
        'Este ticket esta en espera. Primero debe ser llamado desde una ventanilla antes de iniciar la atencion.'
      ]);
      return;
    }

    const detalle = this.detalle();
    if (!this.ticketLlamado(detalle)) {
      this.errores.set([
        'Para iniciar atencion, el ticket debe estar en estado llamado.'
      ]);
      return;
    }

    const ticketId = this.obtenerTicketId(ticket);
    const counterSessionId = this.obtenerCounterSessionId();
    if (!ticketId || !counterSessionId) {
      return;
    }

    this.ejecutarAccion(
      this.operacionService.iniciarAtencionTicket(ticketId, { counterSessionId }),
      'Atencion iniciada.'
    );
  }

  completarTicket(): void {
    const ticket = this.detalle();
    if (!this.ticketEnAtencion(ticket)) {
      this.errores.set(['Para completar, el ticket debe estar en atencion.']);
      return;
    }

    const ticketId = ticket?.ticketId;
    const counterSessionId = this.obtenerCounterSessionId();
    if (!ticketId || !counterSessionId) {
      return;
    }

    this.ejecutarAccion(
      this.operacionService.completarTicket(ticketId, {
        counterSessionId,
        notes: this.normalizarTexto(this.accionForm.controls.notes.value)
      }),
      'Ticket completado.'
    );
  }

  marcarNoShow(): void {
    const ticket = this.detalle();
    if (!this.ticketLlamado(ticket)) {
      this.errores.set(['Para marcar ausente, el ticket debe estar llamado.']);
      return;
    }

    const ticketId = ticket?.ticketId;
    const counterSessionId = this.obtenerCounterSessionId();
    if (!ticketId || !counterSessionId) {
      return;
    }

    this.ejecutarAccion(
      this.operacionService.marcarNoShow(ticketId, {
        counterSessionId,
        reason: this.normalizarTexto(this.accionForm.controls.reason.value)
      }),
      'Ticket marcado como no presentado.'
    );
  }

  cancelarTicket(ticket?: TicketEsperaDTO): void {
    const ticketId = this.obtenerTicketId(ticket);
    const branchId = ticket?.branchId ?? this.detalle()?.branchId ?? this.normalizarNumero(this.accionForm.controls.branchId.value);
    if (!ticketId || !branchId) {
      this.errores.set(['Debes seleccionar un ticket y una sucursal para cancelar.']);
      return;
    }

    const codigo = ticket?.issuedCode ?? this.detalle()?.issuedCode ?? 'seleccionado';
    this.modalTickets.set({
      tipo: 'danger',
      titulo: 'Cancelar ticket',
      mensaje: `El ticket ${codigo} saldra del flujo de atencion actual.`,
      detalles: ['Esta accion quedara registrada en la auditoria operacional.'],
      textoConfirmar: 'Cancelar ticket',
      textoCancelar: 'Volver',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarCancelacion(ticketId, branchId)
    });
  }

  transferirTicket(): void {
    const ticket = this.detalle();
    const branchId = ticket?.branchId ?? this.normalizarNumero(this.accionForm.controls.branchId.value);
    const toQueueServiceId = this.normalizarNumero(this.accionForm.controls.toQueueServiceId.value);

    if (!ticket?.ticketId || !branchId || !toQueueServiceId) {
      this.errores.set(['Debes seleccionar un ticket, una sucursal y un destino para transferir.']);
      this.accionForm.controls.toQueueServiceId.markAsTouched();
      return;
    }

    if (this.ticketCerrado(ticket)) {
      this.errores.set(['No se puede transferir un ticket cerrado.']);
      return;
    }

    const destino = this.destinosTransferencia().find(item => item.queueServiceId === toQueueServiceId);
    if (destino && destino.queueId === ticket.queueId && destino.serviceId === ticket.serviceId) {
      this.errores.set(['El destino debe ser distinto a la fila y servicio actuales.']);
      return;
    }

    this.modalTickets.set({
      tipo: 'warning',
      titulo: 'Transferir ticket',
      mensaje: destino
        ? `El ticket pasara a ${destino.queueName} - ${destino.serviceName} y volvera a quedar en espera.`
        : 'El ticket volvera a quedar en espera en el destino seleccionado.',
      textoConfirmar: 'Transferir ticket',
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarTransferencia(ticket, branchId, toQueueServiceId)
    });
  }

  buscarSesionesActivas(): void {
    this.cargarSesionesActivas();
  }

  limpiarSesionesActivas(): void {
    this.sesionesForm.reset({ branchId: this.seguridadService.valorSedePredeterminada(), reason: '' });
    this.cargarSesionesActivas();
  }

  forzarCierreSesion(sesion: SesionActivaDTO): void {
    this.modalTickets.set({
      tipo: 'danger',
      titulo: 'Cerrar sesion activa',
      mensaje: `Se cerrara la ventanilla ${sesion.counterName} de ${sesion.staffDisplayName}.`,
      detalles: [
        `${sesion.branchName} - ${sesion.counterName}`,
        'Usa esta accion solo para liberar una ventanilla bloqueada o abandonada.'
      ],
      textoConfirmar: 'Cerrar sesion',
      textoCancelar: 'Volver',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarCierreForzadoSesion(sesion)
    });
  }

  confirmarModalTickets(): void {
    const modal = this.modalTickets();
    this.modalTickets.set(null);
    modal?.accionConfirmar?.();
  }

  cerrarModalTickets(): void {
    this.modalTickets.set(null);
  }

  cambiarVista(vista: VistaTickets): void {
    if (vista === 'EMITIR' && !this.puedeEmitirRecepcion()) {
      return;
    }

    if (vista === 'SESIONES' && !this.puedeGestionarSesiones()) {
      return;
    }

    this.vistaActiva.set(vista);
  }

  ticketCerrado(ticket: TicketEstadoWorkflowDTO | null): boolean {
    return Boolean(ticket?.completedAt || ticket?.cancelledAt || ticket?.noShowAt);
  }

  ticketTransferible(ticket: TicketEstadoWorkflowDTO | null): boolean {
    return ['WAITING', 'CALLED', 'IN_SERVICE'].includes(ticket?.currentStatusCode?.toUpperCase() ?? '');
  }

  ticketLlamado(ticket: TicketEstadoWorkflowDTO | null): boolean {
    return ticket?.currentStatusCode?.toUpperCase() === 'CALLED' && !this.ticketCerrado(ticket);
  }

  ticketEnAtencion(ticket: TicketEstadoWorkflowDTO | null): boolean {
    return ticket?.currentStatusCode?.toUpperCase() === 'IN_SERVICE' && !this.ticketCerrado(ticket);
  }

  motivoIniciarDetalle(ticket: TicketEstadoWorkflowDTO | null): string {
    if (!ticket) {
      return 'Selecciona un ticket.';
    }

    if (this.ticketLlamado(ticket)) {
      return 'Iniciar atencion.';
    }

    if (ticket.currentStatusCode?.toUpperCase() === 'WAITING') {
      return 'Primero llama el ticket desde una ventanilla.';
    }

    return `No se puede iniciar desde estado ${ticket.currentStatusName}.`;
  }

  puedeIniciarTicketDesdeLista(ticket: TicketEsperaDTO): boolean {
    return this.disponibilidadInicioTicket(ticket).puede;
  }

  textoBotonIniciarDesdeLista(ticket: TicketEsperaDTO): string {
    return this.disponibilidadInicioTicket(ticket).textoBoton;
  }

  motivoIniciarTicketDesdeLista(ticket: TicketEsperaDTO): string {
    return this.disponibilidadInicioTicket(ticket).motivo ?? 'Iniciar atencion';
  }

  avisoInicioDesdeLista(): string | null {
    const counterSessionId = this.normalizarNumero(this.accionForm.controls.counterSessionId.value);
    if (!counterSessionId) {
      return 'Los tickets de esta bandeja estan en espera. Primero llama el siguiente ticket desde una ventanilla; luego podras iniciar la atencion cuando el estado sea Llamado.';
    }

    const sesionActiva = this.buscarSesionActiva(counterSessionId);
    if (sesionActiva?.isPaused) {
      return `La ventanilla seleccionada esta pausada (${sesionActiva.pauseReasonName ?? 'sin motivo registrado'}). Reanudala o elige otra sesion.`;
    }

    const sesionLocal = this.sesionModulo();
    if (!sesionActiva && sesionLocal?.counterSessionId !== counterSessionId) {
      return 'La sesion seleccionada ya no aparece como activa. Actualiza las sesiones o elige otra ventanilla.';
    }

    return 'La ventanilla ya esta seleccionada. La bandeja permite revisar o cancelar tickets en espera; iniciar atencion aplica solo despues del llamado.';
  }

  etiquetaOpcion(opciones: SelectOptionDTO[], valor: number | string | null | undefined): string {
    return opciones.find(opcion => String(opcion.value) === String(valor))?.label ?? '-';
  }

  destinoEmisionSeleccionado(): QueueServiceSelectOptionDTO | null {
    const queueServiceId = this.normalizarNumero(this.emisionForm.controls.queueServiceId.value);
    return this.destinosEmision().find(destino => destino.queueServiceId === queueServiceId) ?? null;
  }

  prioridadEmisionDeshabilitada(): boolean {
    const destino = this.destinoEmisionSeleccionado();
    return !destino || !destino.allowPriority;
  }

  sesionAccionSeleccionada(): SesionActivaDTO | null {
    const counterSessionId = this.normalizarNumero(this.accionForm.controls.counterSessionId.value);
    return this.buscarSesionActiva(counterSessionId);
  }

  sesionLocalFueraDeLista(): SesionModuloDTO | null {
    const sesion = this.sesionModulo();
    if (!sesion?.counterSessionId) {
      return null;
    }

    return this.buscarSesionActiva(sesion.counterSessionId) ? null : sesion;
  }

  descripcionSesionActiva(sesion: SesionActivaDTO): string {
    const pausa = sesion.isPaused ? ' - pausada' : '';
    return `${sesion.counterName} - ${sesion.staffDisplayName} - ${sesion.branchName}${pausa}`;
  }

  descripcionSesionLocal(sesion: SesionModuloDTO): string {
    const sucursal = this.etiquetaOpcion(this.sucursales(), sesion.branchId);
    return `Sesion local - ${sucursal} - ventanilla ${sesion.counterId}`;
  }

  destinoTransferenciaSeleccionado(): QueueServiceSelectOptionDTO | null {
    const toQueueServiceId = this.normalizarNumero(this.accionForm.controls.toQueueServiceId.value);
    return this.destinosTransferencia().find(destino => destino.queueServiceId === toQueueServiceId) ?? null;
  }

  descripcionEvento(evento: TicketTimelineEventDTO): string {
    if (evento.eventType === 'STATUS') {
      const desde = evento.oldStatusName ?? 'Inicio';
      const hacia = evento.newStatusName ?? 'Sin estado';
      return `${desde} -> ${hacia}`;
    }

    if (evento.eventType === 'TRANSFER') {
      return `${evento.fromQueueName ?? '-'} / ${evento.fromServiceName ?? '-'} -> ${evento.toQueueName ?? '-'} / ${evento.toServiceName ?? '-'}`;
    }

    if (evento.eventType === 'CALL' || evento.eventType === 'RECALL') {
      return `${evento.counterName ?? 'Modulo'} - intento ${evento.callAttempt ?? 1}`;
    }

    return evento.description ?? 'Evento registrado';
  }

  detalleEvento(evento: TicketTimelineEventDTO): string | null {
    const partes = [
      evento.staffDisplayName ? `Funcionario: ${evento.staffDisplayName}` : null,
      evento.reason ? `Motivo: ${evento.reason}` : null,
      evento.counterName ? `Ventanilla: ${evento.counterName}` : null
    ].filter((item): item is string => Boolean(item));

    return partes.length ? partes.join(' - ') : null;
  }

  formatearDuracion(segundos: number | null): string {
    if (segundos === null || segundos === undefined) {
      return '-';
    }

    const minutos = Math.floor(segundos / 60);
    const resto = segundos % 60;
    return minutos > 0 ? `${minutos}m ${resto}s` : `${resto}s`;
  }

  private ejecutarTransferencia(
    ticket: TicketEstadoWorkflowDTO,
    branchId: number,
    toQueueServiceId: number
  ): void {
    if (this.ejecutando()) {
      return;
    }

    this.ejecutando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.transferirTicket(ticket.ticketId, {
      branchId,
      toQueueServiceId,
      reason: this.normalizarTexto(this.accionForm.controls.reason.value)
    }).subscribe({
      next: resultado => {
        this.aplicarDetalle(resultado.ticket);
        this.cargarTimeline(resultado.ticket.ticketId);
        this.accionForm.patchValue({
          toQueueServiceId: '',
          reason: ''
        });
        this.mensaje.set(`Ticket transferido a ${resultado.toQueueName} - ${resultado.toServiceName}.`);
        this.ejecutando.set(false);
        this.cargarTicketsEspera();
        this.cargarMetricas();
      },
      error: error => {
        const sesionInvalida = esErrorSesionModuloInvalida(error);
        if (sesionInvalida) {
          this.limpiarSesionModuloLocal();
        }

        this.errores.set(sesionInvalida
          ? ['La sesion de ventanilla ya no existe. Abre una nueva sesion de modulo.']
          : extraerErrores(error));
        this.ejecutando.set(false);
      }
    });
  }

  private ejecutarCierreForzadoSesion(sesion: SesionActivaDTO): void {
    if (this.ejecutando()) {
      return;
    }

    this.ejecutando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.forzarCierreSesion(sesion.counterSessionId, {
      reason: this.normalizarTexto(this.sesionesForm.controls.reason.value)
    }).subscribe({
      next: () => {
        const sesionLocal = this.sesionModulo();
        if (sesionLocal?.counterSessionId === sesion.counterSessionId) {
          this.limpiarSesionModuloLocal();
        }

        this.mensaje.set(`Ventanilla ${sesion.counterName} cerrada.`);
        this.ejecutando.set(false);
        this.cargarSesionesActivas();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.ejecutando.set(false);
      }
    });
  }

  private ejecutarCancelacion(ticketId: number, branchId: number): void {
    this.ejecutarAccion(
      this.operacionService.cancelarTicket(ticketId, {
        branchId,
        reason: this.normalizarTexto(this.accionForm.controls.reason.value)
      }),
      'Ticket cancelado.'
    );
  }

  private cargarOpcionesIniciales(): void {
    this.cargandoOpciones.set(true);
    forkJoin({
      sucursales: this.operacionService.obtenerSucursales(),
      servicios: this.operacionService.obtenerServicios(),
      prioridades: this.operacionService.obtenerPrioridadesTicket(),
      estados: this.operacionService.obtenerEstadosTicket(),
      origenes: this.operacionService.obtenerOrigenesTicket()
    }).subscribe({
      next: opciones => {
        this.sucursales.set(opciones.sucursales);
        this.servicios.set(opciones.servicios);
        this.prioridades.set(opciones.prioridades);
        this.estados.set(opciones.estados);
        this.origenes.set(opciones.origenes);
        this.aplicarSedePredeterminada();
        this.cargarDestinosEmision(this.normalizarNumero(this.emisionForm.controls.branchId.value));
        this.cargarFilasEspera(this.normalizarNumero(this.filtrosEsperaForm.controls.branchId.value));
        this.cargarFilasMetricas(this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value));
        this.cargarFuncionariosMetricas(this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value));
        this.cargarDestinosTransferencia(this.normalizarNumero(this.accionForm.controls.branchId.value));
        this.cargandoOpciones.set(false);
        this.sincronizarRealtimeSedes();
        this.cargarSesionesActivas();
        this.cargarTicketsEspera();
        this.cargarMetricas();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  private cargarFilasEspera(branchId: number | null): void {
    this.operacionService.obtenerFilas(branchId).subscribe({
      next: filas => this.filasEspera.set(filas),
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private aplicarSedePredeterminada(): void {
    if (!this.seguridadService.debePreseleccionarSede()) {
      return;
    }

    const branchId = this.seguridadService.valorSedePredeterminada();
    if (!this.emisionForm.controls.branchId.value) {
      this.emisionForm.patchValue({ branchId }, { emitEvent: false });
    }
    if (!this.filtrosEsperaForm.controls.branchId.value) {
      this.filtrosEsperaForm.patchValue({ branchId }, { emitEvent: false });
    }
    if (!this.filtrosMetricasForm.controls.branchId.value) {
      this.filtrosMetricasForm.patchValue({ branchId }, { emitEvent: false });
    }
    if (!this.accionForm.controls.branchId.value) {
      this.accionForm.patchValue({ branchId }, { emitEvent: false });
    }
    if (!this.sesionesForm.controls.branchId.value) {
      this.sesionesForm.patchValue({ branchId }, { emitEvent: false });
    }
  }

  private cargarFilasMetricas(branchId: number | null): void {
    this.operacionService.obtenerFilas(branchId).subscribe({
      next: filas => this.filasMetricas.set(filas),
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private cargarDestinosEmision(branchId: number | null): void {
    if (!branchId) {
      this.destinosEmision.set([]);
      this.sincronizarPrioridadEmision();
      return;
    }

    this.cargandoDestinosEmision.set(true);
    this.operacionService.obtenerDestinosDerivacion(branchId).subscribe({
      next: destinos => {
        this.destinosEmision.set(destinos);
        this.cargandoDestinosEmision.set(false);
        this.sincronizarPrioridadEmision();
      },
      error: error => {
        this.destinosEmision.set([]);
        this.errores.set(extraerErrores(error));
        this.cargandoDestinosEmision.set(false);
        this.sincronizarPrioridadEmision();
      }
    });
  }

  private cargarFuncionariosMetricas(branchId: number | null): void {
    this.operacionService.obtenerFuncionarios(branchId).subscribe({
      next: funcionarios => this.funcionariosMetricas.set(funcionarios),
      error: error => this.errores.set(extraerErrores(error))
    });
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
        this.destinosTransferencia.set([]);
        this.errores.set(extraerErrores(error));
        this.cargandoDestinosTransferencia.set(false);
      }
    });
  }

  private cargarTimeline(ticketId: number): void {
    this.cargandoTimeline.set(true);

    this.operacionService.obtenerTimelineTicket(ticketId).subscribe({
      next: timeline => {
        this.timeline.set(timeline);
        this.cargandoTimeline.set(false);
      },
      error: error => {
        this.timeline.set(null);
        this.errores.set(extraerErrores(error));
        this.cargandoTimeline.set(false);
      }
    });
  }

  private cargarSesionesActivas(): void {
    if (!this.puedeGestionarSesiones()) {
      this.sesionesActivas.set([]);
      return;
    }

    this.cargandoSesionesActivas.set(true);
    this.operacionService.obtenerSesionesActivas({
      branchId: this.normalizarNumero(this.sesionesForm.controls.branchId.value)
    }).subscribe({
      next: sesiones => {
        this.sesionesActivas.set(sesiones);
        this.cargandoSesionesActivas.set(false);
      },
      error: error => {
        this.sesionesActivas.set([]);
        this.errores.set(extraerErrores(error));
        this.cargandoSesionesActivas.set(false);
      }
    });
  }

  private registrarRealtime(): void {
    this.subscription.add(
      this.turnosRealtimeService.ticketIssued$.subscribe(evento => this.aplicarTicketEmitidoRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.ticketUpdated$.subscribe(evento => this.aplicarTicketActualizadoRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.ticketCalled$.subscribe(evento => this.aplicarTicketLlamadoRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.ticketTransferred$.subscribe(evento => this.aplicarTransferenciaRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionOpened$.subscribe(evento => this.aplicarSesionRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionClosed$.subscribe(evento => this.aplicarSesionRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionPaused$.subscribe(evento => this.aplicarSesionRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionResumed$.subscribe(evento => this.aplicarSesionRealtime(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.queuePaused$.subscribe(evento => this.aplicarFilaRealtime(evento, 'Fila pausada por realtime.'))
    );
    this.subscription.add(
      this.turnosRealtimeService.queueResumed$.subscribe(evento => this.aplicarFilaRealtime(evento, 'Fila reanudada por realtime.'))
    );
  }

  private aplicarTicketEmitidoRealtime(evento: TicketIssuedRealtimeDTO): void {
    if (this.eventoAfectaTickets(evento.branchId, evento.queueId, evento.serviceId, evento.ticketId)) {
      this.programarRefreshTickets(`Nuevo ticket ${evento.issuedCode} emitido por realtime.`);
    }
  }

  private aplicarTicketActualizadoRealtime(evento: TicketUpdatedRealtimeDTO): void {
    const afectaDetalle = this.detalle()?.ticketId === evento.ticketId;

    if (afectaDetalle) {
      this.aplicarDetalle({
        ticketId: evento.ticketId,
        branchId: evento.branchId,
        queueId: evento.queueId,
        serviceId: evento.serviceId,
        issuedCode: evento.issuedCode,
        currentStatusId: evento.currentStatusId,
        currentStatusCode: evento.currentStatusCode,
        currentStatusName: evento.currentStatusName,
        issuedAt: evento.issuedAt,
        firstCalledAt: evento.firstCalledAt,
        serviceStartedAt: evento.serviceStartedAt,
        completedAt: evento.completedAt,
        cancelledAt: evento.cancelledAt,
        noShowAt: evento.noShowAt,
        notes: evento.notes
      });
      this.cargarTimeline(evento.ticketId);
      this.mensaje.set(`Ticket ${evento.issuedCode} actualizado a ${evento.currentStatusName}.`);
    }

    if (afectaDetalle || this.eventoAfectaTickets(evento.branchId, evento.queueId, evento.serviceId, evento.ticketId, evento.currentStatusId)) {
      this.programarRefreshTickets('Tickets actualizados por realtime.');
    }
  }

  private aplicarTicketLlamadoRealtime(evento: TicketCalledRealtimeDTO): void {
    if (this.detalle()?.ticketId === evento.ticketId) {
      this.refrescarDetalleRealtime(
        evento.ticketId,
        `Ticket ${evento.issuedCode} llamado en ${evento.counterName}.`
      );
    }

    if (this.eventoAfectaTickets(evento.branchId, evento.queueId, evento.serviceId, evento.ticketId)) {
      this.programarRefreshTickets('Tickets actualizados por llamado realtime.');
    }

    if (this.eventoAfectaSesiones(evento.branchId)) {
      this.programarRefreshSesiones('Sesiones activas actualizadas por realtime.');
    }
  }

  private aplicarTransferenciaRealtime(evento: TicketTransferredRealtimeDTO): void {
    const detalleActual = this.detalle();
    const afectaDetalle = detalleActual?.ticketId === evento.ticketId;
    const afectaVista = afectaDetalle || this.transferenciaAfectaTickets(evento);

    if (!afectaVista) {
      return;
    }

    if (afectaDetalle && detalleActual) {
      this.detalle.set({
        ...detalleActual,
        queueId: evento.toQueueId,
        serviceId: evento.toServiceId,
        currentStatusId: evento.currentStatusId,
        currentStatusCode: evento.currentStatusCode,
        currentStatusName: evento.currentStatusName,
        notes: evento.reason ?? detalleActual.notes
      });
      this.accionForm.patchValue({ toQueueServiceId: '' });
      this.mensaje.set(`Ticket ${evento.issuedCode} transferido a ${evento.toQueueName} - ${evento.toServiceName}.`);
      this.cargarTimeline(evento.ticketId);
    }

    this.programarRefreshTickets('Tickets actualizados por transferencia realtime.');
    if (this.eventoAfectaSesiones(evento.branchId)) {
      this.programarRefreshSesiones('Sesiones activas actualizadas por realtime.');
    }
  }

  private aplicarSesionRealtime(
    evento:
      CounterSessionOpenedRealtimeDTO |
      CounterSessionClosedRealtimeDTO |
      CounterSessionPausedRealtimeDTO |
      CounterSessionResumedRealtimeDTO
  ): void {
    if ('endedAt' in evento && this.sesionModulo()?.counterSessionId === evento.counterSessionId) {
      this.limpiarSesionModuloLocal();
      this.mensaje.set('La ventanilla local fue cerrada por realtime.');
    }

    if (this.eventoAfectaSesiones(evento.branchId)) {
      this.programarRefreshSesiones('Sesiones activas actualizadas por realtime.');
    }
  }

  private aplicarFilaRealtime(evento: QueuePausedRealtimeDTO | QueueResumedRealtimeDTO, mensaje: string): void {
    if (this.eventoAfectaTickets(evento.branchId, evento.queueId)) {
      this.programarRefreshTickets(mensaje);
    }

    if (this.eventoAfectaSesiones(evento.branchId)) {
      this.programarRefreshSesiones('Sesiones activas actualizadas por realtime.');
    }
  }

  private transferenciaAfectaTickets(evento: TicketTransferredRealtimeDTO): boolean {
    if (this.ticketVisible(evento.ticketId)) {
      return true;
    }

    const branchIdEspera = this.normalizarNumero(this.filtrosEsperaForm.controls.branchId.value);
    const queueIdEspera = this.normalizarNumero(this.filtrosEsperaForm.controls.queueId.value);
    const serviceIdEspera = this.normalizarNumero(this.filtrosEsperaForm.controls.serviceId.value);
    const branchIdMetricas = this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value);
    const queueIdMetricas = this.normalizarNumero(this.filtrosMetricasForm.controls.queueId.value);
    const serviceIdMetricas = this.normalizarNumero(this.filtrosMetricasForm.controls.serviceId.value);

    const afectaEspera = (!branchIdEspera || branchIdEspera === evento.branchId) &&
      (!queueIdEspera || queueIdEspera === evento.fromQueueId || queueIdEspera === evento.toQueueId) &&
      (!serviceIdEspera || serviceIdEspera === evento.fromServiceId || serviceIdEspera === evento.toServiceId);
    const afectaMetricas = (!branchIdMetricas || branchIdMetricas === evento.branchId) &&
      (!queueIdMetricas || queueIdMetricas === evento.fromQueueId || queueIdMetricas === evento.toQueueId) &&
      (!serviceIdMetricas || serviceIdMetricas === evento.fromServiceId || serviceIdMetricas === evento.toServiceId);

    return afectaEspera || afectaMetricas;
  }

  private eventoAfectaTickets(
    branchId: number,
    queueId?: number | null,
    serviceId?: number | null,
    ticketId?: number | null,
    statusId?: number | null
  ): boolean {
    if (ticketId && this.ticketVisible(ticketId)) {
      return true;
    }

    const afectaEspera = this.coincideFiltrosBasicos(
      branchId,
      queueId,
      serviceId,
      this.normalizarNumero(this.filtrosEsperaForm.controls.branchId.value),
      this.normalizarNumero(this.filtrosEsperaForm.controls.queueId.value),
      this.normalizarNumero(this.filtrosEsperaForm.controls.serviceId.value)
    );
    const afectaMetricas = this.coincideFiltrosBasicos(
      branchId,
      queueId,
      serviceId,
      this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value),
      this.normalizarNumero(this.filtrosMetricasForm.controls.queueId.value),
      this.normalizarNumero(this.filtrosMetricasForm.controls.serviceId.value)
    ) && this.coincideFiltroOpcional(
      this.normalizarNumero(this.filtrosMetricasForm.controls.statusId.value),
      statusId
    );

    return afectaEspera || afectaMetricas;
  }

  private eventoAfectaSesiones(branchId: number): boolean {
    const branchIdSesiones = this.normalizarNumero(this.sesionesForm.controls.branchId.value);
    const branchIdAccion = this.normalizarNumero(this.accionForm.controls.branchId.value);

    return (!branchIdSesiones || branchIdSesiones === branchId) ||
      Boolean(branchIdAccion && branchIdAccion === branchId);
  }

  private sincronizarRealtimeSedes(): void {
    const siguientes = this.obtenerSedesRealtime();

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

  private obtenerSedesRealtime(): Set<number> {
    const todasLasSedes = this.sucursales()
      .map(sucursal => Number(sucursal.value))
      .filter(value => Number.isFinite(value) && value > 0);
    const esperaTodas = !this.normalizarNumero(this.filtrosEsperaForm.controls.branchId.value);
    const metricasTodas = !this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value);
    const sesionesTodas = this.puedeGestionarSesiones() &&
      !this.normalizarNumero(this.sesionesForm.controls.branchId.value);

    if ((esperaTodas || metricasTodas || sesionesTodas) && todasLasSedes.length > 0) {
      return new Set(todasLasSedes);
    }

    return new Set([
      this.normalizarNumero(this.emisionForm.controls.branchId.value),
      this.normalizarNumero(this.filtrosEsperaForm.controls.branchId.value),
      this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value),
      this.normalizarNumero(this.accionForm.controls.branchId.value),
      this.normalizarNumero(this.sesionesForm.controls.branchId.value)
    ].filter((value): value is number => Boolean(value && value > 0)));
  }

  private liberarRealtimeSedes(): void {
    for (const branchId of this.sedesRealtimeActuales) {
      void this.turnosRealtimeService
        .salirSede(branchId)
        .catch(error => this.manejarErrorRealtime(error));
    }

    this.sedesRealtimeActuales.clear();
  }

  private programarRefreshTickets(mensaje: string): void {
    if (this.ticketsRefreshTimer) {
      clearTimeout(this.ticketsRefreshTimer);
    }

    this.ticketsRefreshTimer = setTimeout(() => {
      this.ticketsRefreshTimer = null;
      this.cargarTicketsEspera();
      this.cargarMetricas();
      this.mensaje.set(mensaje);
    }, 700);
  }

  private programarRefreshSesiones(mensaje: string): void {
    if (!this.puedeGestionarSesiones()) {
      return;
    }

    if (this.sesionesRefreshTimer) {
      clearTimeout(this.sesionesRefreshTimer);
    }

    this.sesionesRefreshTimer = setTimeout(() => {
      this.sesionesRefreshTimer = null;
      this.cargarSesionesActivas();
      this.mensaje.set(mensaje);
    }, 700);
  }

  private manejarErrorRealtime(error: unknown): void {
    const mensaje = error instanceof Error ? error.message : 'No se pudo conectar con realtime.';
    this.mensaje.set(`Realtime no disponible: ${mensaje}`);
  }

  private refrescarDetalleRealtime(ticketId: number, mensaje: string): void {
    if (this.detalle()?.ticketId !== ticketId) {
      return;
    }

    this.cargandoDetalle.set(true);
    this.operacionService.obtenerTicket(ticketId).subscribe({
      next: ticket => {
        if (this.detalle()?.ticketId === ticket.ticketId) {
          this.aplicarDetalle(ticket);
          this.cargarTimeline(ticket.ticketId);
          this.mensaje.set(mensaje);
        }
        this.cargandoDetalle.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoDetalle.set(false);
      }
    });
  }

  private ticketVisible(ticketId: number): boolean {
    return this.detalle()?.ticketId === ticketId ||
      this.ticketsEspera().some(ticket => ticket.ticketId === ticketId) ||
      this.metricas().some(ticket => ticket.ticketId === ticketId);
  }

  private coincideFiltrosBasicos(
    branchIdEvento: number,
    queueIdEvento: number | null | undefined,
    serviceIdEvento: number | null | undefined,
    branchIdFiltro: number | null,
    queueIdFiltro: number | null,
    serviceIdFiltro: number | null
  ): boolean {
    return this.coincideFiltroOpcional(branchIdFiltro, branchIdEvento) &&
      this.coincideFiltroOpcional(queueIdFiltro, queueIdEvento) &&
      this.coincideFiltroOpcional(serviceIdFiltro, serviceIdEvento);
  }

  private coincideFiltroOpcional(filtro: number | null, valorEvento: number | null | undefined): boolean {
    return !filtro || valorEvento === null || valorEvento === undefined || filtro === valorEvento;
  }

  private cargarTicketsEspera(): void {
    this.cargandoEspera.set(true);
    this.errores.set([]);

    this.operacionService.obtenerTicketsEspera({
      page: this.paginaEspera(),
      pageSize: this.pageSize,
      branchId: this.normalizarNumero(this.filtrosEsperaForm.controls.branchId.value),
      queueId: this.normalizarNumero(this.filtrosEsperaForm.controls.queueId.value),
      serviceId: this.normalizarNumero(this.filtrosEsperaForm.controls.serviceId.value),
      priorityId: this.normalizarNumero(this.filtrosEsperaForm.controls.priorityId.value),
      sourceId: this.normalizarNumero(this.filtrosEsperaForm.controls.sourceId.value)
    }).subscribe({
      next: resultado => {
        this.ticketsEspera.set(resultado.items);
        this.totalEspera.set(resultado.totalCount);
        this.paginasEspera.set(resultado.totalPages);
        this.cargandoEspera.set(false);
      },
      error: error => {
        this.ticketsEspera.set([]);
        this.totalEspera.set(0);
        this.paginasEspera.set(0);
        this.errores.set(extraerErrores(error));
        this.cargandoEspera.set(false);
      }
    });
  }

  private cargarMetricas(): void {
    this.cargandoMetricas.set(true);
    this.errores.set([]);

    this.operacionService.obtenerMetricasTickets({
      page: this.paginaMetricas(),
      pageSize: this.pageSize,
      branchId: this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value),
      queueId: this.normalizarNumero(this.filtrosMetricasForm.controls.queueId.value),
      serviceId: this.normalizarNumero(this.filtrosMetricasForm.controls.serviceId.value),
      priorityId: this.normalizarNumero(this.filtrosMetricasForm.controls.priorityId.value),
      sourceId: this.normalizarNumero(this.filtrosMetricasForm.controls.sourceId.value),
      statusId: this.normalizarNumero(this.filtrosMetricasForm.controls.statusId.value),
      staffId: this.normalizarNumero(this.filtrosMetricasForm.controls.staffId.value),
      ticketDateFrom: this.normalizarTexto(this.filtrosMetricasForm.controls.ticketDateFrom.value),
      ticketDateTo: this.normalizarTexto(this.filtrosMetricasForm.controls.ticketDateTo.value),
      search: this.normalizarTexto(this.filtrosMetricasForm.controls.search.value)
    }).subscribe({
      next: resultado => {
        this.metricas.set(resultado.items);
        this.totalMetricas.set(resultado.totalCount);
        this.paginasMetricas.set(resultado.totalPages);
        this.cargandoMetricas.set(false);
      },
      error: error => {
        this.metricas.set([]);
        this.totalMetricas.set(0);
        this.paginasMetricas.set(0);
        this.errores.set(extraerErrores(error));
        this.cargandoMetricas.set(false);
      }
    });
  }

  private ejecutarAccion(peticion: Observable<TicketEstadoWorkflowDTO>, textoExito: string): void {
    if (this.ejecutando()) {
      return;
    }

    this.ejecutando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    peticion.subscribe({
      next: ticket => {
        this.aplicarDetalle(ticket);
        this.cargarTimeline(ticket.ticketId);
        this.accionForm.patchValue({ notes: '', reason: '' });
        this.mensaje.set(textoExito);
        this.ejecutando.set(false);
        this.cargarTicketsEspera();
        this.cargarMetricas();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.ejecutando.set(false);
      }
    });
  }

  private aplicarDetalle(ticket: TicketEstadoWorkflowDTO): void {
    this.detalle.set(ticket);
    this.detalleForm.patchValue({ ticketCode: ticket.issuedCode }, { emitEvent: false });
    this.accionForm.patchValue({ branchId: String(ticket.branchId) });
  }

  private construirReporteHistoricoQuery(): TicketReportQuery {
    return {
      branchId: this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value),
      queueId: this.normalizarNumero(this.filtrosMetricasForm.controls.queueId.value),
      serviceId: this.normalizarNumero(this.filtrosMetricasForm.controls.serviceId.value),
      priorityId: this.normalizarNumero(this.filtrosMetricasForm.controls.priorityId.value),
      sourceId: this.normalizarNumero(this.filtrosMetricasForm.controls.sourceId.value),
      statusId: this.normalizarNumero(this.filtrosMetricasForm.controls.statusId.value),
      staffId: this.normalizarNumero(this.filtrosMetricasForm.controls.staffId.value),
      ticketDateFrom: this.normalizarTexto(this.filtrosMetricasForm.controls.ticketDateFrom.value),
      ticketDateTo: this.normalizarTexto(this.filtrosMetricasForm.controls.ticketDateTo.value),
      granularity: 'DAY',
      search: this.normalizarTexto(this.filtrosMetricasForm.controls.search.value),
      slaWaitingMinutes: 10
    };
  }

  private obtenerTicketId(ticket?: TicketEsperaDTO): number | null {
    return ticket?.ticketId ?? this.detalle()?.ticketId ?? null;
  }

  private disponibilidadInicioTicket(ticket: TicketEsperaDTO): DisponibilidadInicioTicket {
    if (this.ejecutando()) {
      return {
        puede: false,
        textoBoton: 'Procesando',
        motivo: 'Hay una accion de ticket en curso.'
      };
    }

    const counterSessionId = this.normalizarNumero(this.accionForm.controls.counterSessionId.value);
    if (!counterSessionId) {
      return {
        puede: false,
        textoBoton: 'Elegir sesion',
        motivo: 'Selecciona una ventanilla de atencion en el panel Detalle y acciones antes de iniciar el ticket.'
      };
    }

    const sesionActiva = this.buscarSesionActiva(counterSessionId);
    const sesionLocal = this.sesionModulo();
    const branchIdSesion = sesionActiva?.branchId ??
      (sesionLocal?.counterSessionId === counterSessionId ? sesionLocal.branchId : null);

    if (sesionActiva?.isPaused) {
      return {
        puede: false,
        textoBoton: 'Pausada',
        motivo: `La ventanilla ${sesionActiva.counterName} esta pausada. Reanudala o elige otra sesion.`
      };
    }

    if (!branchIdSesion) {
      return {
        puede: false,
        textoBoton: 'Elegir sesion',
        motivo: 'La sesion seleccionada ya no esta activa. Actualiza la lista o elige otra ventanilla.'
      };
    }

    if (branchIdSesion !== ticket.branchId) {
      return {
        puede: false,
        textoBoton: 'Otra sede',
        motivo: 'La ventanilla seleccionada pertenece a otra sucursal. Elige una sesion de la misma sede del ticket.'
      };
    }

    return {
      puede: true,
      textoBoton: 'Iniciar',
      motivo: null
    };
  }

  private obtenerBranchIdBusquedaTicket(): number | null {
    return this.normalizarNumero(this.accionForm.controls.branchId.value) ??
      this.normalizarNumero(this.filtrosEsperaForm.controls.branchId.value) ??
      this.normalizarNumero(this.filtrosMetricasForm.controls.branchId.value) ??
      this.detalle()?.branchId ??
      null;
  }

  private obtenerCounterSessionId(): number | null {
    const counterSessionId = this.normalizarNumero(this.accionForm.controls.counterSessionId.value);
    if (!counterSessionId) {
      this.accionForm.controls.counterSessionId.markAsTouched();
      this.errores.set(['Debes indicar una sesion de modulo activa.']);
      return null;
    }

    return counterSessionId;
  }

  private buscarSesionActiva(counterSessionId: number | null): SesionActivaDTO | null {
    if (!counterSessionId) {
      return null;
    }

    return this.sesionesActivas().find(sesion => sesion.counterSessionId === counterSessionId) ?? null;
  }

  private aplicarSucursalSesionSeleccionada(counterSessionId: number | null): void {
    const sesionActiva = this.buscarSesionActiva(counterSessionId);
    const sesionLocal = this.sesionModulo();
    const branchId = sesionActiva?.branchId ??
      (sesionLocal?.counterSessionId === counterSessionId ? sesionLocal.branchId : null);

    if (!branchId || String(branchId) === this.accionForm.controls.branchId.value) {
      return;
    }

    this.accionForm.patchValue({ branchId: String(branchId) });
  }

  private obtenerSesionModulo(): SesionModuloDTO | null {
    const valor = localStorage.getItem(LLAVE_SESION_MODULO);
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

  private limpiarSesionModuloLocal(): void {
    limpiarSesionModuloGuardada();
    this.sesionModulo.set(null);
    this.accionForm.patchValue({ counterSessionId: '' });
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

  private normalizarDocumento(valor: unknown): string | null {
    return this.normalizarTexto(valor)?.toUpperCase() ?? null;
  }

  private sincronizarPrioridadEmision(): void {
    const destino = this.destinoEmisionSeleccionado();
    if (!destino || !destino.allowPriority) {
      this.emisionForm.controls.priorityId.setValue('', { emitEvent: false });
    }
  }

  private fechaRelativa(offsetDias: number): string {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + offsetDias);
    return fecha.toISOString().slice(0, 10);
  }

  private descargarBlob(blob: Blob, nombre: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = nombre;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private normalizarCodigoTicket(valor: unknown): string | null {
    if (typeof valor !== 'string') {
      return null;
    }

    const codigo = valor.trim().toUpperCase();
    return codigo ? codigo : null;
  }

  private agregarOpcionTicketBusqueda(
    opciones: Map<string, TicketLookupOption>,
    issuedCode: string,
    descripcion: string
  ): void {
    const codigo = this.normalizarCodigoTicket(issuedCode);
    if (!codigo || opciones.has(codigo)) {
      return;
    }

    opciones.set(codigo, { codigo, descripcion });
  }
}
