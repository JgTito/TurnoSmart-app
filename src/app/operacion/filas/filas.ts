import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import {
  ModalMensaje,
  ModalMensajeTipo
} from '../../compartidos/componentes/modal-mensaje/modal-mensaje';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { SelectBuscador } from '../../compartidos/componentes/select-buscador/select-buscador';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { QueuePausedRealtimeDTO, QueueResumedRealtimeDTO } from '../../realtime/realtime';
import { TurnosRealtimeService } from '../../realtime/turnos-realtime.service';
import { SeguridadService } from '../../seguridad/seguridad.service';
import { QueueControlItemDTO, SelectOptionDTO } from '../operacion';
import { OperacionService } from '../operacion.service';

type EstadoFiltroFila = '' | 'ACTIVE' | 'PAUSED';

interface ModalFilas {
  tipo: ModalMensajeTipo;
  titulo: string;
  mensaje: string;
  detalles?: string[];
  textoConfirmar?: string;
  textoCancelar?: string;
  mostrarCancelar?: boolean;
  accionConfirmar?: () => void;
}

@Component({
  selector: 'app-control-filas',
  imports: [DatePipe, ReactiveFormsModule, MostrarErrores, ModalMensaje, SelectBuscador],
  templateUrl: './filas.html',
  styleUrl: './filas.css'
})
export class ControlFilas implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private seguridadService = inject(SeguridadService);
  private turnosRealtimeService = inject(TurnosRealtimeService);
  private subscription = new Subscription();
  private sedesRealtimeActuales = new Set<number>();
  private realtimeRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  sucursales = signal<SelectOptionDTO[]>([]);
  motivosPausa = signal<SelectOptionDTO[]>([]);
  filas = signal<QueueControlItemDTO[]>([]);
  filaSeleccionada = signal<QueueControlItemDTO | null>(null);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  modalFilas = signal<ModalFilas | null>(null);
  cargando = signal(false);
  cargandoOpciones = signal(false);
  ejecutando = signal(false);
  estadoFiltro = signal<EstadoFiltroFila>('');
  busqueda = signal('');

  totalFilas = computed(() => this.filas().length);
  totalPausadas = computed(() => this.filas().filter(fila => fila.isPaused).length);
  totalActivas = computed(() => this.totalFilas() - this.totalPausadas());
  filasFiltradas = computed(() => {
    const estado = this.estadoFiltro();
    const busqueda = this.busqueda();

    return this.filas().filter(fila => {
      const coincideEstado =
        !estado ||
        (estado === 'PAUSED' && fila.isPaused) ||
        (estado === 'ACTIVE' && !fila.isPaused);
      const texto = [
        fila.branchName,
        fila.queueCode,
        fila.queueName,
        fila.ticketPrefix,
        fila.pauseReasonName,
        fila.pausedByStaffName,
        fila.notes
      ].filter(Boolean).join(' ').toLowerCase();

      return coincideEstado && (!busqueda || texto.includes(busqueda));
    });
  });

  filtrosForm = this.fb.group({
    branchId: [''],
    status: ['' as EstadoFiltroFila],
    search: ['']
  });

  accionForm = this.fb.group({
    pauseReasonId: ['', [Validators.required]],
    notes: ['']
  });

  ngOnInit(): void {
    this.registrarRealtime();

    this.subscription.add(
      this.filtrosForm.controls.branchId.valueChanges.subscribe(() => {
        this.filaSeleccionada.set(null);
        this.cargarFilas();
        this.sincronizarRealtime();
      })
    );

    this.subscription.add(
      this.filtrosForm.controls.status.valueChanges.subscribe(value =>
        this.estadoFiltro.set((value ?? '') as EstadoFiltroFila))
    );

    this.subscription.add(
      this.filtrosForm.controls.search.valueChanges.subscribe(value =>
        this.busqueda.set(this.normalizarBusqueda(value)))
    );

    this.cargarOpciones();
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    this.liberarRealtime();
    if (this.realtimeRefreshTimer) {
      clearTimeout(this.realtimeRefreshTimer);
    }
  }

  buscar(): void {
    this.cargarFilas();
  }

  limpiar(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosForm.reset({
      branchId,
      status: '',
      search: ''
    });
    this.estadoFiltro.set('');
    this.busqueda.set('');
    this.filaSeleccionada.set(null);
    this.cargarFilas();
  }

  seleccionarPausa(fila: QueueControlItemDTO): void {
    this.filaSeleccionada.set(fila);
    this.accionForm.reset({ pauseReasonId: '', notes: '' });
    this.errores.set([]);
    this.mensaje.set(null);
  }

  cancelarPausa(): void {
    this.filaSeleccionada.set(null);
    this.accionForm.reset({ pauseReasonId: '', notes: '' });
  }

  pausarSeleccionada(): void {
    const fila = this.filaSeleccionada();
    if (!fila || fila.isPaused || this.ejecutando()) {
      return;
    }

    if (this.accionForm.invalid) {
      this.accionForm.markAllAsTouched();
      return;
    }

    const motivo = this.etiquetaOpcion(
      this.motivosPausa(),
      this.accionForm.controls.pauseReasonId.value
    );

    this.modalFilas.set({
      tipo: 'warning',
      titulo: 'Pausar fila',
      mensaje: `La fila ${fila.queueName} dejara de recibir llamados hasta que sea reanudada.`,
      detalles: [`${fila.branchName} - ${motivo}`],
      textoConfirmar: 'Pausar fila',
      textoCancelar: 'Volver',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarPausa(fila)
    });
  }

  reanudarFila(fila: QueueControlItemDTO): void {
    if (!fila.isPaused || this.ejecutando()) {
      return;
    }

    this.modalFilas.set({
      tipo: 'warning',
      titulo: 'Reanudar fila',
      mensaje: `La fila ${fila.queueName} volvera a estar disponible para llamados.`,
      detalles: [`${fila.branchName}${fila.pauseReasonName ? ' - ' + fila.pauseReasonName : ''}`],
      textoConfirmar: 'Reanudar fila',
      textoCancelar: 'Volver',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarReanudar(fila)
    });
  }

  confirmarModalFilas(): void {
    const modal = this.modalFilas();
    this.modalFilas.set(null);
    modal?.accionConfirmar?.();
  }

  cerrarModalFilas(): void {
    this.modalFilas.set(null);
  }

  claseEstadoFila(fila: QueueControlItemDTO): string {
    return fila.isPaused ? 'badge badge--warning' : 'badge badge--ok';
  }

  etiquetaEstadoFila(fila: QueueControlItemDTO): string {
    return fila.isPaused ? 'Pausada' : 'Operativa';
  }

  formatearMinutos(minutos: number | null): string {
    if (minutos === null || minutos === undefined) {
      return '-';
    }

    if (minutos < 60) {
      return `${minutos} min`;
    }

    return `${(minutos / 60).toFixed(1)} h`;
  }

  trackFila(_: number, fila: QueueControlItemDTO): string {
    return `${fila.branchId}-${fila.queueId}`;
  }

  private cargarOpciones(): void {
    this.cargandoOpciones.set(true);
    forkJoin({
      sucursales: this.operacionService.obtenerSucursales(),
      motivos: this.operacionService.obtenerMotivosPausa('QUEUE')
    }).subscribe({
      next: opciones => {
        this.sucursales.set(opciones.sucursales);
        this.motivosPausa.set(opciones.motivos);
        this.aplicarSedePredeterminada();
        this.cargandoOpciones.set(false);
        this.sincronizarRealtime();
        this.cargarFilas();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  private cargarFilas(desdeRealtime = false): void {
    this.cargando.set(true);
    if (!desdeRealtime) {
      this.errores.set([]);
      this.mensaje.set(null);
    }

    this.operacionService.obtenerControlFilas(
      this.normalizarNumero(this.filtrosForm.controls.branchId.value)
    ).subscribe({
      next: filas => {
        this.filas.set(filas);
        this.sincronizarSeleccion(filas);
        this.cargando.set(false);
        if (desdeRealtime) {
          this.mensaje.set('Control de filas actualizado por realtime.');
        }
      },
      error: error => {
        this.filas.set([]);
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private ejecutarPausa(fila: QueueControlItemDTO): void {
    this.ejecutando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.pausarFila(fila.queueId, {
      branchId: fila.branchId,
      pauseReasonId: this.normalizarNumero(this.accionForm.controls.pauseReasonId.value) ?? 0,
      notes: this.normalizarTexto(this.accionForm.controls.notes.value)
    }).subscribe({
      next: () => {
        this.mensaje.set(`Fila ${fila.queueName} pausada.`);
        this.ejecutando.set(false);
        this.filaSeleccionada.set(null);
        this.accionForm.reset({ pauseReasonId: '', notes: '' });
        this.cargarFilas();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.ejecutando.set(false);
      }
    });
  }

  private ejecutarReanudar(fila: QueueControlItemDTO): void {
    this.ejecutando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.reanudarFila(fila.queueId, {
      branchId: fila.branchId
    }).subscribe({
      next: () => {
        this.mensaje.set(`Fila ${fila.queueName} reanudada.`);
        this.ejecutando.set(false);
        this.cargarFilas();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.ejecutando.set(false);
      }
    });
  }

  private sincronizarSeleccion(filas: QueueControlItemDTO[]): void {
    const seleccionada = this.filaSeleccionada();
    if (!seleccionada) {
      return;
    }

    const actualizada = filas.find(fila =>
      fila.branchId === seleccionada.branchId && fila.queueId === seleccionada.queueId);
    this.filaSeleccionada.set(actualizada && !actualizada.isPaused ? actualizada : null);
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
      this.turnosRealtimeService.queuePaused$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.queueResumed$.subscribe(evento => this.refrescarSiAfecta(evento))
    );
  }

  private refrescarSiAfecta(evento: QueuePausedRealtimeDTO | QueueResumedRealtimeDTO): void {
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
      this.cargarFilas(true);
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
        void this.turnosRealtimeService.salirSede(actual).catch(error => this.manejarErrorRealtime(error));
      }
    }

    for (const siguiente of siguientes) {
      if (!this.sedesRealtimeActuales.has(siguiente)) {
        void this.turnosRealtimeService.unirSede(siguiente).catch(error => this.manejarErrorRealtime(error));
      }
    }

    this.sedesRealtimeActuales = siguientes;
  }

  private liberarRealtime(): void {
    for (const branchId of this.sedesRealtimeActuales) {
      void this.turnosRealtimeService.salirSede(branchId).catch(error => this.manejarErrorRealtime(error));
    }

    this.sedesRealtimeActuales.clear();
  }

  private manejarErrorRealtime(error: unknown): void {
    const mensaje = error instanceof Error ? error.message : 'No se pudo conectar con realtime.';
    this.mensaje.set(`Realtime no disponible: ${mensaje}`);
  }

  private etiquetaOpcion(opciones: SelectOptionDTO[], valor: number | string | null | undefined): string {
    return opciones.find(opcion => String(opcion.value) === String(valor))?.label ?? '-';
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

  private normalizarBusqueda(valor: unknown): string {
    return typeof valor === 'string'
      ? valor.trim().toLowerCase()
      : '';
  }
}
