import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { HealthCheckItemDTO } from '../../observabilidad/salud-tecnica';
import { SaludTecnicaService } from '../../observabilidad/salud-tecnica.service';
import {
  CounterSessionClosedRealtimeDTO,
  CounterSessionOpenedRealtimeDTO,
  CounterSessionPausedRealtimeDTO,
  CounterSessionResumedRealtimeDTO,
  DeviceStatusRealtimeDTO,
  QueuePausedRealtimeDTO,
  QueueResumedRealtimeDTO,
  TicketCalledRealtimeDTO,
  TicketIssuedRealtimeDTO,
  TicketTransferredRealtimeDTO,
  TicketUpdatedRealtimeDTO
} from '../../realtime/realtime';
import { TurnosRealtimeService } from '../../realtime/turnos-realtime.service';
import { SeguridadService } from '../../seguridad/seguridad.service';
import {
  OperationalEventItemDTO,
  OperationalMonitoringSummaryDTO,
  QueuePauseMonitoringItemDTO,
  SelectOptionDTO,
  StuckTicketDTO
} from '../operacion';
import { OperacionService } from '../operacion.service';

@Component({
  selector: 'app-observabilidad-operativa',
  imports: [DatePipe, ReactiveFormsModule, MostrarErrores],
  templateUrl: './observabilidad.html',
  styleUrl: './observabilidad.css'
})
export class ObservabilidadOperativa implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private turnosRealtimeService = inject(TurnosRealtimeService);
  private saludTecnicaService = inject(SaludTecnicaService);
  private seguridadService = inject(SeguridadService);
  private subscription = new Subscription();
  private sedesRealtimeActuales = new Set<number>();
  private realtimeRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  sucursales = signal<SelectOptionDTO[]>([]);
  resumen = signal<OperationalMonitoringSummaryDTO | null>(null);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargando = signal(false);
  cargandoOpciones = signal(false);
  saludTecnica = this.saludTecnicaService.snapshot;
  estadoApi = computed(() => this.saludTecnicaService.estadoApi());
  estadoBaseDatos = computed(() => this.saludTecnicaService.estadoBaseDatos());

  totalTicketsAtascados = computed(() => {
    const tickets = this.resumen()?.tickets;
    return tickets ? tickets.stuckWaiting + tickets.stuckCalled + tickets.stuckInService : 0;
  });

  totalEventosFuncionales = computed(() => {
    const resumen = this.resumen();
    return resumen
      ? resumen.realtime.errors + resumen.realtime.warnings + resumen.printing.errors + resumen.printing.warnings
      : 0;
  });

  filtrosForm = this.fb.group({
    branchId: [''],
    stuckWaitingMinutes: [30],
    stuckCalledMinutes: [10],
    stuckInServiceMinutes: [45],
    deviceOfflineMinutes: [15],
    longSessionHours: [8],
    recentEventsHours: [24]
  });

  ngOnInit(): void {
    this.registrarRealtime();
    this.subscription.add(
      this.filtrosForm.controls.branchId.valueChanges.subscribe(() => this.sincronizarRealtime())
    );
    this.saludTecnicaService.refrescar();
    this.cargarOpciones();
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    this.liberarRealtime();
    if (this.realtimeRefreshTimer) {
      clearTimeout(this.realtimeRefreshTimer);
    }
  }

  buscar(desdeRealtime = false): void {
    this.cargando.set(true);
    if (!desdeRealtime) {
      this.errores.set([]);
      this.mensaje.set(null);
    }

    this.operacionService.obtenerMonitoreoOperativo({
      branchId: this.normalizarNumero(this.filtrosForm.controls.branchId.value),
      stuckWaitingMinutes: this.normalizarNumero(this.filtrosForm.controls.stuckWaitingMinutes.value) ?? 30,
      stuckCalledMinutes: this.normalizarNumero(this.filtrosForm.controls.stuckCalledMinutes.value) ?? 10,
      stuckInServiceMinutes: this.normalizarNumero(this.filtrosForm.controls.stuckInServiceMinutes.value) ?? 45,
      deviceOfflineMinutes: this.normalizarNumero(this.filtrosForm.controls.deviceOfflineMinutes.value) ?? 15,
      longSessionHours: this.normalizarNumero(this.filtrosForm.controls.longSessionHours.value) ?? 8,
      recentEventsHours: this.normalizarNumero(this.filtrosForm.controls.recentEventsHours.value) ?? 24
    }).subscribe({
      next: resumen => {
        this.resumen.set(resumen);
        this.mensaje.set(desdeRealtime
          ? 'Monitoreo operativo actualizado por realtime.'
          : 'Monitoreo operativo actualizado.');
        this.cargando.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
    this.sincronizarRealtime();
  }

  limpiar(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosForm.reset({
      branchId,
      stuckWaitingMinutes: 30,
      stuckCalledMinutes: 10,
      stuckInServiceMinutes: 45,
      deviceOfflineMinutes: 15,
      longSessionHours: 8,
      recentEventsHours: 24
    });
    this.buscar();
  }

  claseEstado(level: string): string {
    return `status-card status-card--${level}`;
  }

  refrescarSaludTecnica(): void {
    this.saludTecnicaService.refrescar();
  }

  claseHealth(estado: string | null | undefined): string {
    const status = estado ?? 'Unknown';
    return status === 'Healthy'
      ? 'badge badge--ok'
      : status === 'Degraded'
        ? 'badge badge--warning'
        : status === 'Unhealthy'
          ? 'badge badge--danger'
          : 'badge';
  }

  etiquetaHealth(estado: string | null | undefined): string {
    const status = estado ?? 'Unknown';
    if (status === 'Healthy') {
      return 'Operativa';
    }

    if (status === 'Degraded') {
      return 'Degradada';
    }

    if (status === 'Unhealthy') {
      return 'No disponible';
    }

    return 'Pendiente';
  }

  obtenerCheck(nombre: string): HealthCheckItemDTO | null {
    return this.saludTecnica().general?.checks.find(check => check.name === nombre) ??
      this.saludTecnica().ready?.checks.find(check => check.name === nombre) ??
      this.saludTecnica().live?.checks.find(check => check.name === nombre) ??
      null;
  }

  etiquetaDispositivo(tipo: string): string {
    return tipo === 'PUBLIC_DISPLAY' ? 'Pantalla publica' : 'Totem';
  }

  claseSeveridad(severity: string): string {
    const normalized = severity.toLowerCase();
    return normalized === 'error'
      ? 'badge badge--danger'
      : normalized === 'warning'
        ? 'badge badge--warning'
        : 'badge';
  }

  formatearMinutos(minutos: number | null): string {
    if (minutos === null || minutos === undefined) {
      return 'Sin heartbeat';
    }

    if (minutos < 60) {
      return `${minutos} min`;
    }

    const horas = minutos / 60;
    return `${horas.toFixed(1)} h`;
  }

  trackTicket(_: number, ticket: StuckTicketDTO): number {
    return ticket.ticketId;
  }

  trackQueuePause(_: number, queue: QueuePauseMonitoringItemDTO): number {
    return queue.queuePauseId;
  }

  trackEvent(_: number, event: OperationalEventItemDTO): number {
    return event.auditLogId;
  }

  private cargarOpciones(): void {
    this.cargandoOpciones.set(true);
    this.operacionService.obtenerSucursales().subscribe({
      next: sucursales => {
        this.sucursales.set(sucursales);
        this.aplicarSedePredeterminada();
        this.cargandoOpciones.set(false);
        this.sincronizarRealtime();
        this.buscar();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  private normalizarNumero(valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }

    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
  }

  private aplicarSedePredeterminada(): void {
    if (!this.seguridadService.debePreseleccionarSede() || this.filtrosForm.controls.branchId.value) {
      return;
    }

    this.filtrosForm.patchValue({
      branchId: this.seguridadService.valorSedePredeterminada()
    }, { emitEvent: false });
  }

  private registrarRealtime(): void {
    this.subscription.add(
      this.turnosRealtimeService.ticketIssued$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.ticketUpdated$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.ticketCalled$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.ticketTransferred$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionOpened$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionClosed$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionPaused$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionResumed$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.queuePaused$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.queueResumed$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.deviceOnline$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.deviceOffline$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
  }

  private refrescarSiAfecta(
    evento:
      TicketIssuedRealtimeDTO |
      TicketUpdatedRealtimeDTO |
      TicketCalledRealtimeDTO |
      TicketTransferredRealtimeDTO |
      CounterSessionOpenedRealtimeDTO |
      CounterSessionClosedRealtimeDTO |
      CounterSessionPausedRealtimeDTO |
      CounterSessionResumedRealtimeDTO |
      QueuePausedRealtimeDTO |
      QueueResumedRealtimeDTO |
      DeviceStatusRealtimeDTO
  ): void {
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
    if (branchId && branchId !== evento.branchId) {
      return;
    }

    this.programarRefreshRealtime();
  }

  private programarRefreshRealtime(): void {
    if (this.realtimeRefreshTimer) {
      clearTimeout(this.realtimeRefreshTimer);
    }

    this.realtimeRefreshTimer = setTimeout(() => {
      this.realtimeRefreshTimer = null;
      this.buscar(true);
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
}
