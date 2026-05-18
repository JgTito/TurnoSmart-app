import { NgTemplateOutlet } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Subscription, forkJoin, of } from 'rxjs';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { SeguridadService } from '../../seguridad/seguridad.service';
import {
  QueueServiceSelectOptionDTO,
  ReportGranularity,
  SelectOptionDTO,
  TicketReportBreakdownItemDTO,
  TicketReportBranchProductivityDTO,
  TicketReportHourlyDTO,
  TicketReportOutcomeItemDTO,
  TicketReportPeriodDTO,
  TicketReportQueueSlaDTO,
  TicketReportServiceRankingDTO,
  TicketReportQuery,
  TicketReportSummaryDTO
} from '../operacion';
import { OperacionService } from '../operacion.service';

@Component({
  selector: 'app-reportes',
  imports: [NgTemplateOutlet, ReactiveFormsModule, MostrarErrores],
  templateUrl: './reportes.html',
  styleUrl: './reportes.css'
})
export class Reportes implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private seguridadService = inject(SeguridadService);
  private subscription = new Subscription();

  sucursales = signal<SelectOptionDTO[]>([]);
  filas = signal<SelectOptionDTO[]>([]);
  servicios = signal<QueueServiceSelectOptionDTO[]>([]);
  prioridades = signal<SelectOptionDTO[]>([]);
  origenes = signal<SelectOptionDTO[]>([]);
  estados = signal<SelectOptionDTO[]>([]);
  funcionarios = signal<SelectOptionDTO[]>([]);
  resumen = signal<TicketReportSummaryDTO | null>(null);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargando = signal(false);
  exportando = signal(false);
  cargandoOpciones = signal(false);

  maxPeriodoTickets = computed(() => {
    const periodos = this.resumen()?.periods ?? [];
    return Math.max(1, ...periodos.map(periodo => periodo.issuedTickets));
  });
  maxProductividadTickets = computed(() => {
    const items = this.resumen()?.breakdowns.byBranchProductivity ?? [];
    return Math.max(1, ...items.map(item => item.totalTickets));
  });
  maxHoraTickets = computed(() => {
    const items = this.resumen()?.breakdowns.byHour ?? [];
    return Math.max(1, ...items.map(item => item.issuedTickets));
  });
  maxServicioTickets = computed(() => {
    const items = this.resumen()?.breakdowns.byService ?? [];
    return Math.max(1, ...items.map(item => item.totalTickets));
  });
  reporteSinDatos = computed(() => (this.resumen()?.totals.totalTickets ?? 0) === 0);

  filtrosForm = this.fb.group({
    branchId: [''],
    queueId: [''],
    queueServiceId: [''],
    priorityId: [''],
    sourceId: [''],
    statusId: [''],
    staffId: [''],
    ticketDateFrom: [this.fechaRelativa(-29)],
    ticketDateTo: [this.fechaRelativa(0)],
    granularity: ['DAY'],
    slaWaitingMinutes: [10]
  });

  ngOnInit(): void {
    this.cargarOpciones();

    this.subscription.add(
      this.filtrosForm.controls.branchId.valueChanges.subscribe(value => {
        const branchId = this.normalizarNumero(value);
        this.filtrosForm.patchValue({ queueId: '', queueServiceId: '', staffId: '' }, { emitEvent: false });
        this.cargarOpcionesDependientes(branchId);
      })
    );

    this.subscription.add(
      this.filtrosForm.controls.queueId.valueChanges.subscribe(value => {
        const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
        const queueId = this.normalizarNumero(value);
        this.filtrosForm.patchValue({ queueServiceId: '' }, { emitEvent: false });
        this.cargarServiciosFila(branchId, queueId);
      })
    );
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }

  buscar(): void {
    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.obtenerReporteTickets(this.construirQuery()).subscribe({
      next: resumen => {
        this.resumen.set(resumen);
        this.mensaje.set('Reporte actualizado.');
        this.cargando.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  limpiar(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosForm.reset({
      branchId,
      queueId: '',
      queueServiceId: '',
      priorityId: '',
      sourceId: '',
      statusId: '',
      staffId: '',
      ticketDateFrom: this.fechaRelativa(-29),
      ticketDateTo: this.fechaRelativa(0),
      granularity: 'DAY',
      slaWaitingMinutes: 10
    });
    this.cargarOpcionesDependientes(this.normalizarNumero(branchId));
    this.buscar();
  }

  aplicarRangoRapido(dias: number): void {
    this.filtrosForm.patchValue({
      ticketDateFrom: this.fechaRelativa(-(dias - 1)),
      ticketDateTo: this.fechaRelativa(0),
      granularity: dias > 45 ? 'WEEK' : 'DAY'
    });
    this.buscar();
  }

  exportar(format: 'csv' | 'excel'): void {
    if (this.exportando()) {
      return;
    }

    this.exportando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.exportarReporteTickets(this.construirQuery(), format).subscribe({
      next: blob => {
        const extension = format === 'excel' ? 'xls' : 'csv';
        this.descargarBlob(blob, `reporte-tickets-${this.fechaRelativa(0)}.${extension}`);
        this.mensaje.set(format === 'excel' ? 'Excel generado.' : 'CSV generado.');
        this.exportando.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.exportando.set(false);
      }
    });
  }

  exportarAmbos(): void {
    if (this.exportando()) {
      return;
    }

    this.exportando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    const query = this.construirQuery();
    forkJoin({
      csv: this.operacionService.exportarReporteTickets(query, 'csv'),
      excel: this.operacionService.exportarReporteTickets(query, 'excel')
    }).subscribe({
      next: archivos => {
        const fecha = this.fechaRelativa(0);
        this.descargarBlob(archivos.csv, `reporte-tickets-${fecha}.csv`);
        this.descargarBlob(archivos.excel, `reporte-tickets-${fecha}.xls`);
        this.mensaje.set('CSV y Excel generados.');
        this.exportando.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.exportando.set(false);
      }
    });
  }

  formatearSegundos(segundos: number | null): string {
    if (segundos === null || segundos === undefined) {
      return '-';
    }

    if (segundos < 60) {
      return `${Math.round(segundos)} s`;
    }

    const minutos = segundos / 60;
    return minutos < 60
      ? `${minutos.toFixed(1)} min`
      : `${(minutos / 60).toFixed(1)} h`;
  }

  etiquetaGranularidad(granularity: string): string {
    return granularity === 'MONTH'
      ? 'Mensual'
      : granularity === 'WEEK'
        ? 'Semanal'
        : 'Diaria';
  }

  etiquetaSla(status: string): string {
    return status === 'GOOD'
      ? 'Bueno'
      : status === 'WARNING'
        ? 'Alerta'
        : status === 'CRITICAL'
          ? 'Critico'
          : 'Sin datos';
  }

  claseSla(status: string): string {
    return status === 'GOOD'
      ? 'badge badge--ok'
      : status === 'WARNING'
        ? 'badge badge--warning'
        : status === 'CRITICAL'
          ? 'badge badge--danger'
          : 'badge';
  }

  anchoPeriodo(periodo: TicketReportPeriodDTO): number {
    return Math.max(4, Math.round(periodo.issuedTickets * 100 / this.maxPeriodoTickets()));
  }

  anchoProductividad(item: TicketReportBranchProductivityDTO): number {
    return Math.max(4, Math.round(item.totalTickets * 100 / this.maxProductividadTickets()));
  }

  anchoHora(item: TicketReportHourlyDTO): number {
    return Math.max(4, Math.round(item.issuedTickets * 100 / this.maxHoraTickets()));
  }

  anchoServicio(item: TicketReportServiceRankingDTO): number {
    return Math.max(4, Math.round(item.totalTickets * 100 / this.maxServicioTickets()));
  }

  anchoSla(item: TicketReportQueueSlaDTO): number {
    return item.eligibleTickets === 0 ? 4 : Math.max(4, Math.round(item.complianceRate));
  }

  trackPeriodo(_: number, periodo: TicketReportPeriodDTO): string {
    return periodo.periodKey;
  }

  trackBreakdown(_: number, item: TicketReportBreakdownItemDTO): string {
    return item.key;
  }

  trackProductividad(_: number, item: TicketReportBranchProductivityDTO): string {
    return item.key;
  }

  trackHora(_: number, item: TicketReportHourlyDTO): string {
    return item.hourLabel;
  }

  trackServicio(_: number, item: TicketReportServiceRankingDTO): string {
    return item.key;
  }

  trackResultado(_: number, item: TicketReportOutcomeItemDTO): string {
    return item.key;
  }

  trackFilaSla(_: number, item: TicketReportQueueSlaDTO): string {
    return item.key;
  }

  placeholderServicioFila(): string {
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
    const queueId = this.normalizarNumero(this.filtrosForm.controls.queueId.value);

    if (!branchId) {
      return 'Selecciona una sede';
    }

    return queueId ? 'Todos los servicios de la fila' : 'Todos los servicios de la sede';
  }

  private cargarOpciones(): void {
    this.cargandoOpciones.set(true);
    forkJoin({
      sucursales: this.operacionService.obtenerSucursales(),
      filas: this.operacionService.obtenerFilas(null),
      prioridades: this.operacionService.obtenerPrioridadesTicket(),
      origenes: this.operacionService.obtenerOrigenesTicket(),
      estados: this.operacionService.obtenerEstadosTicket(),
      funcionarios: this.operacionService.obtenerFuncionarios(null)
    }).subscribe({
      next: opciones => {
        this.sucursales.set(opciones.sucursales);
        this.filas.set(opciones.filas);
        this.prioridades.set(opciones.prioridades);
        this.origenes.set(opciones.origenes);
        this.estados.set(opciones.estados);
        this.funcionarios.set(opciones.funcionarios);
        this.aplicarSedePredeterminada();
        const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
        if (branchId) {
          this.cargarOpcionesDependientes(branchId);
        }
        this.cargandoOpciones.set(false);
        this.buscar();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  private cargarOpcionesDependientes(branchId: number | null): void {
    forkJoin({
      filas: this.operacionService.obtenerFilas(branchId),
      servicios: branchId
        ? this.operacionService.obtenerDestinosDerivacion(branchId, null)
        : of([] as QueueServiceSelectOptionDTO[]),
      funcionarios: this.operacionService.obtenerFuncionarios(branchId)
    }).subscribe({
      next: opciones => {
        this.filas.set(opciones.filas);
        this.servicios.set(opciones.servicios);
        this.funcionarios.set(opciones.funcionarios);
      },
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private cargarServiciosFila(branchId: number | null, queueId: number | null): void {
    if (!branchId) {
      this.servicios.set([]);
      return;
    }

    this.operacionService.obtenerDestinosDerivacion(branchId, queueId).subscribe({
      next: servicios => this.servicios.set(servicios),
      error: error => this.errores.set(extraerErrores(error))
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

  private construirQuery(): TicketReportQuery {
    const servicioFila = this.servicioFilaSeleccionado();

    return {
      branchId: this.normalizarNumero(this.filtrosForm.controls.branchId.value),
      queueId: servicioFila?.queueId ?? this.normalizarNumero(this.filtrosForm.controls.queueId.value),
      serviceId: servicioFila?.serviceId ?? null,
      priorityId: this.normalizarNumero(this.filtrosForm.controls.priorityId.value),
      sourceId: this.normalizarNumero(this.filtrosForm.controls.sourceId.value),
      statusId: this.normalizarNumero(this.filtrosForm.controls.statusId.value),
      staffId: this.normalizarNumero(this.filtrosForm.controls.staffId.value),
      ticketDateFrom: this.normalizarTexto(this.filtrosForm.controls.ticketDateFrom.value),
      ticketDateTo: this.normalizarTexto(this.filtrosForm.controls.ticketDateTo.value),
      granularity: (this.normalizarTexto(this.filtrosForm.controls.granularity.value) ?? 'DAY') as ReportGranularity,
      search: null,
      slaWaitingMinutes: this.normalizarNumero(this.filtrosForm.controls.slaWaitingMinutes.value) ?? 10
    };
  }

  private servicioFilaSeleccionado(): QueueServiceSelectOptionDTO | null {
    const queueServiceId = this.normalizarNumero(this.filtrosForm.controls.queueServiceId.value);
    if (!queueServiceId) {
      return null;
    }

    return this.servicios().find(servicio => servicio.queueServiceId === queueServiceId) ?? null;
  }

  private descargarBlob(blob: Blob, nombre: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = nombre;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private fechaRelativa(offsetDias: number): string {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + offsetDias);
    return fecha.toISOString().slice(0, 10);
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
}
