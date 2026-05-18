import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Chart, ChartConfiguration, registerables } from 'chart.js';
import { Subscription, forkJoin } from 'rxjs';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { SelectBuscador } from '../../compartidos/componentes/select-buscador/select-buscador';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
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
  AverageTimesDTO,
  DashboardQuery,
  OutcomeBreakdownDTO,
  QueueAverageWaitDTO,
  QueueBacklogDTO,
  QueueSlaDTO,
  QueueServiceSelectOptionDTO,
  SelectOptionDTO,
  SesionActivaDTO,
  StaffProductivityDTO,
  TicketOutcomesDTO,
  TicketsIssuedByDayDTO,
  TicketsIssuedByHourDTO
} from '../operacion';
import { OperacionService } from '../operacion.service';

Chart.register(...registerables);

type RealtimeDashboardSubscription =
  | { tipo: 'all-branches'; branchIds: number[] }
  | { tipo: 'branch'; branchId: number }
  | { tipo: 'queue'; branchId: number; queueId: number };

interface StaffProductivityChartItem {
  staffId: number;
  staffDisplayName: string;
  calledTickets: number;
  startedTickets: number;
  completedTickets: number;
  noShowTickets: number;
  cancelledTickets: number;
  transferredTickets: number;
  queueCount: number;
}

interface EmbudoItem {
  label: string;
  value: number;
}

@Component({
  selector: 'app-dashboard-operacion',
  imports: [ReactiveFormsModule, MostrarErrores, SelectBuscador],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard implements OnInit, AfterViewInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private turnosRealtimeService = inject(TurnosRealtimeService);
  private seguridadService = inject(SeguridadService);
  private subscription = new Subscription();
  private viewLista = false;
  private realtimeActual: RealtimeDashboardSubscription | null = null;
  private realtimeRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private chartEmitidos: Chart<any> | null = null;
  private chartTicketsHora: Chart<any> | null = null;
  private chartTiempos: Chart<any> | null = null;
  private chartResultados: Chart<any> | null = null;
  private chartProductividad: Chart<any> | null = null;
  private chartSlaFilas: Chart<any> | null = null;
  private chartBacklogFilas: Chart<any> | null = null;
  private chartEsperaFilas: Chart<any> | null = null;
  private chartAusentesCancelados: Chart<any> | null = null;
  private chartEmbudo: Chart<any> | null = null;
  private chartOcupacion: Chart<any> | null = null;

  @ViewChild('emitidosChart') private emitidosChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('ticketsHoraChart') private ticketsHoraChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('tiemposChart') private tiemposChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('resultadosChart') private resultadosChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('productividadChart') private productividadChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('slaFilasChart') private slaFilasChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('backlogFilasChart') private backlogFilasChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('esperaFilasChart') private esperaFilasChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('ausentesCanceladosChart') private ausentesCanceladosChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('embudoChart') private embudoChart?: ElementRef<HTMLCanvasElement>;
  @ViewChild('ocupacionChart') private ocupacionChart?: ElementRef<HTMLCanvasElement>;

  sucursales = signal<SelectOptionDTO[]>([]);
  filas = signal<SelectOptionDTO[]>([]);
  servicios = signal<QueueServiceSelectOptionDTO[]>([]);
  funcionarios = signal<SelectOptionDTO[]>([]);
  origenes = signal<SelectOptionDTO[]>([]);
  emitidosPorDia = signal<TicketsIssuedByDayDTO[]>([]);
  emitidosPorHora = signal<TicketsIssuedByHourDTO[]>([]);
  tiemposPromedio = signal<AverageTimesDTO | null>(null);
  resultados = signal<TicketOutcomesDTO | null>(null);
  productividad = signal<StaffProductivityDTO[]>([]);
  slaFilas = signal<QueueSlaDTO[]>([]);
  backlogFilas = signal<QueueBacklogDTO[]>([]);
  esperaFilas = signal<QueueAverageWaitDTO[]>([]);
  resultadosFilaServicio = signal<OutcomeBreakdownDTO[]>([]);
  sesionesActivas = signal<SesionActivaDTO[]>([]);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargandoOpciones = signal(false);
  cargandoDashboard = signal(false);
  paginaProductividad = signal(1);
  totalProductividad = signal(0);
  paginasProductividad = signal(0);
  readonly pageSizeProductividad = 10;
  productividadAgrupada = computed<StaffProductivityChartItem[]>(() => {
    const agrupado = new Map<number, StaffProductivityChartItem>();

    this.productividad().forEach(item => {
      const existente = agrupado.get(item.staffId);
      if (existente) {
        existente.calledTickets += item.calledTickets;
        existente.startedTickets += item.startedTickets;
        existente.completedTickets += item.completedTickets;
        existente.noShowTickets += item.noShowTickets;
        existente.cancelledTickets += item.cancelledTickets;
        existente.transferredTickets += item.transferredTickets;
        existente.queueCount += 1;
        return;
      }

      agrupado.set(item.staffId, {
        staffId: item.staffId,
        staffDisplayName: item.staffDisplayName,
        calledTickets: item.calledTickets,
        startedTickets: item.startedTickets,
        completedTickets: item.completedTickets,
        noShowTickets: item.noShowTickets,
        cancelledTickets: item.cancelledTickets,
        transferredTickets: item.transferredTickets,
        queueCount: 1
      });
    });

    return Array.from(agrupado.values())
      .sort((left, right) => right.completedTickets - left.completedTickets);
  });
  funcionariosProductividadPagina = computed(() => this.productividadAgrupada().length);
  totalBacklogActual = computed(() =>
    this.backlogFilas().reduce((total, item) => total + item.totalOpenTickets, 0)
  );
  filasSlaCriticas = computed(() =>
    this.slaFilas().filter(item => item.status === 'CRITICAL').length
  );
  cumplimientoSlaPromedio = computed(() => {
    const filas = this.slaFilas().filter(item => item.eligibleTickets > 0);
    if (filas.length === 0) {
      return 0;
    }

    const total = filas.reduce((acumulado, item) => acumulado + item.complianceRate, 0);
    return Number((total / filas.length).toFixed(1));
  });
  sesionesEnPausa = computed(() => this.sesionesActivas().filter(sesion => sesion.isPaused).length);
  totalIncidencias = computed(() =>
    this.resultadosFilaServicio()
      .reduce((total, item) => total + item.noShowTickets + item.cancelledTickets, 0)
  );
  embudoAtencion = computed<EmbudoItem[]>(() => {
    const resultados = this.resultados();
    const tiempos = this.tiemposPromedio();

    return [
      { label: 'Emitidos', value: resultados?.totalTickets ?? 0 },
      { label: 'Llamados', value: tiempos?.calledTickets ?? resultados?.calledTickets ?? 0 },
      { label: 'Iniciados', value: tiempos?.startedTickets ?? resultados?.inServiceTickets ?? 0 },
      { label: 'Completados', value: resultados?.completedTickets ?? 0 }
    ];
  });

  filtrosForm = this.fb.group({
    branchId: [''],
    queueId: [''],
    queueServiceId: [''],
    sourceId: [''],
    staffId: [''],
    ticketDateFrom: [this.fechaLocalISO(this.desplazarDias(new Date(), -6))],
    ticketDateTo: [this.fechaLocalISO(new Date())],
    slaWaitingMinutes: [10]
  });

  ngOnInit(): void {
    this.subscription.add(
      this.filtrosForm.controls.branchId.valueChanges.subscribe(value => {
        const branchId = this.normalizarNumero(value);
        this.filtrosForm.patchValue({ queueId: '', queueServiceId: '', staffId: '' }, { emitEvent: false });
        this.cargarFilas(branchId);
        this.cargarServiciosFila(branchId, null);
        this.cargarFuncionarios(branchId);
        this.sincronizarRealtime();
      })
    );

    this.subscription.add(
      this.filtrosForm.controls.queueId.valueChanges.subscribe(value => {
        const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
        const queueId = this.normalizarNumero(value);
        this.filtrosForm.patchValue({ queueServiceId: '' }, { emitEvent: false });
        this.cargarServiciosFila(branchId, queueId);
        this.sincronizarRealtime();
      })
    );

    this.subscription.add(
      this.filtrosForm.controls.queueServiceId.valueChanges.subscribe(() => this.sincronizarRealtime())
    );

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
      this.turnosRealtimeService.ticketTransferred$.subscribe(evento => this.refrescarSiAfectaTransferencia(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionOpened$.subscribe(evento => this.refrescarOperacionSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionClosed$.subscribe(evento => this.refrescarOperacionSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionPaused$.subscribe(evento => this.refrescarOperacionSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.counterSessionResumed$.subscribe(evento => this.refrescarOperacionSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.queuePaused$.subscribe(evento => this.refrescarOperacionSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.queueResumed$.subscribe(evento => this.refrescarOperacionSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.deviceOnline$.subscribe(evento => this.refrescarOperacionSiAfecta(evento))
    );
    this.subscription.add(
      this.turnosRealtimeService.deviceOffline$.subscribe(evento => this.refrescarOperacionSiAfecta(evento))
    );

    this.cargarOpcionesIniciales();
  }

  ngAfterViewInit(): void {
    this.viewLista = true;
    this.renderizarGraficos();
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    this.liberarRealtime();
    if (this.realtimeRefreshTimer) {
      clearTimeout(this.realtimeRefreshTimer);
    }
    this.destruirGraficos();
  }

  buscar(): void {
    this.paginaProductividad.set(1);
    this.sincronizarRealtime();
    this.cargarDashboard();
  }

  limpiar(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosForm.reset({
      branchId,
      queueId: '',
      queueServiceId: '',
      sourceId: '',
      staffId: '',
      ticketDateFrom: this.fechaLocalISO(this.desplazarDias(new Date(), -6)),
      ticketDateTo: this.fechaLocalISO(new Date()),
      slaWaitingMinutes: 10
    });
    this.filas.set([]);
    this.servicios.set([]);
    this.funcionarios.set([]);
    const sede = this.normalizarNumero(branchId);
    this.cargarFilas(sede);
    this.cargarServiciosFila(sede, null);
    this.cargarFuncionarios(sede);
    this.paginaProductividad.set(1);
    this.liberarRealtime();
    this.cargarDashboard();
  }

  paginaAnteriorProductividad(): void {
    if (this.paginaProductividad() <= 1) {
      return;
    }

    this.paginaProductividad.update(valor => valor - 1);
    this.cargarDashboard();
  }

  paginaSiguienteProductividad(): void {
    if (this.paginaProductividad() >= this.paginasProductividad()) {
      return;
    }

    this.paginaProductividad.update(valor => valor + 1);
    this.cargarDashboard();
  }

  formatearSegundos(segundos: number | null): string {
    if (segundos === null || segundos === undefined) {
      return '-';
    }

    const minutos = segundos / 60;
    return minutos >= 1 ? `${minutos.toFixed(1)} min` : `${Math.round(segundos)} s`;
  }

  private cargarOpcionesIniciales(): void {
    this.cargandoOpciones.set(true);
    forkJoin({
      sucursales: this.operacionService.obtenerSucursales(),
      origenes: this.operacionService.obtenerOrigenesTicket()
    }).subscribe({
      next: opciones => {
        this.sucursales.set(opciones.sucursales);
        this.origenes.set(opciones.origenes);
        this.aplicarSedePredeterminada();
        const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
        this.cargarFilas(branchId);
        this.cargarServiciosFila(branchId, null);
        this.cargarFuncionarios(branchId);
        this.cargandoOpciones.set(false);
        this.sincronizarRealtime();
        this.cargarDashboard();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  placeholderServicioFila(): string {
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
    const queueId = this.normalizarNumero(this.filtrosForm.controls.queueId.value);

    if (!branchId) {
      return 'Selecciona una sede';
    }

    return queueId ? 'Todos los servicios de la fila' : 'Todos los servicios de la sede';
  }

  private cargarFilas(branchId: number | null): void {
    if (!branchId) {
      this.filas.set([]);
      return;
    }

    this.operacionService.obtenerFilas(branchId).subscribe({
      next: filas => this.filas.set(filas),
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

  private cargarFuncionarios(branchId: number | null): void {
    this.operacionService.obtenerFuncionarios(branchId).subscribe({
      next: funcionarios => this.funcionarios.set(funcionarios),
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private cargarDashboard(desdeRealtime = false): void {
    const query = this.construirQuery();
    this.cargandoDashboard.set(true);
    if (!desdeRealtime) {
      this.errores.set([]);
      this.mensaje.set(null);
    }

    forkJoin({
      emitidos: this.operacionService.obtenerDashboardTicketsEmitidosPorDia(query),
      emitidosHora: this.operacionService.obtenerDashboardTicketsEmitidosPorHora(query),
      tiempos: this.operacionService.obtenerDashboardTiemposPromedio(query),
      resultados: this.operacionService.obtenerDashboardResultados(query),
      productividad: this.operacionService.obtenerDashboardProductividad({
        ...query,
        page: this.paginaProductividad(),
        pageSize: this.pageSizeProductividad,
        staffId: this.normalizarNumero(this.filtrosForm.controls.staffId.value)
      }),
      slaFilas: this.operacionService.obtenerDashboardSlaFilas({
        ...query,
        slaWaitingMinutes: this.slaWaitingMinutesFiltro()
      }),
      backlogFilas: this.operacionService.obtenerDashboardBacklogFilas(query),
      esperaFilas: this.operacionService.obtenerDashboardEsperaFilas(query),
      resultadosFilaServicio: this.operacionService.obtenerDashboardResultadosFilaServicio(query),
      sesionesActivas: this.operacionService.obtenerSesionesActivas({ branchId: query.branchId })
    }).subscribe({
      next: respuesta => {
        this.emitidosPorDia.set(respuesta.emitidos);
        this.emitidosPorHora.set(respuesta.emitidosHora);
        this.tiemposPromedio.set(respuesta.tiempos);
        this.resultados.set(respuesta.resultados);
        this.productividad.set(respuesta.productividad.items);
        this.slaFilas.set(respuesta.slaFilas);
        this.backlogFilas.set(respuesta.backlogFilas);
        this.esperaFilas.set(respuesta.esperaFilas);
        this.resultadosFilaServicio.set(respuesta.resultadosFilaServicio);
        this.sesionesActivas.set(respuesta.sesionesActivas);
        this.totalProductividad.set(respuesta.productividad.totalCount);
        this.paginasProductividad.set(respuesta.productividad.totalPages);
        this.cargandoDashboard.set(false);
        if (desdeRealtime) {
          this.mensaje.set('Dashboard actualizado por realtime.');
        }
        this.renderizarGraficos();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoDashboard.set(false);
      }
    });
  }

  private construirQuery(): DashboardQuery {
    const servicioFila = this.servicioFilaSeleccionado();

    return {
      branchId: this.normalizarNumero(this.filtrosForm.controls.branchId.value),
      queueId: servicioFila?.queueId ?? this.normalizarNumero(this.filtrosForm.controls.queueId.value),
      serviceId: servicioFila?.serviceId ?? null,
      sourceId: this.normalizarNumero(this.filtrosForm.controls.sourceId.value),
      ticketDateFrom: this.normalizarTexto(this.filtrosForm.controls.ticketDateFrom.value),
      ticketDateTo: this.normalizarTexto(this.filtrosForm.controls.ticketDateTo.value)
    };
  }

  private renderizarGraficos(): void {
    if (!this.viewLista) {
      return;
    }

    this.renderizarEmitidos();
    this.renderizarTicketsHora();
    this.renderizarTiempos();
    this.renderizarResultados();
    this.renderizarSlaFilas();
    this.renderizarBacklogFilas();
    this.renderizarEsperaFilas();
    this.renderizarAusentesCancelados();
    this.renderizarEmbudo();
    this.renderizarOcupacion();
    this.renderizarProductividad();
  }

  private renderizarEmitidos(): void {
    const canvas = this.emitidosChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const datos = this.emitidosPorDia();
    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: datos.map(item => this.formatearFecha(item.ticketDate)),
        datasets: [{
          label: 'Tickets emitidos',
          data: datos.map(item => item.issuedTickets),
          backgroundColor: '#0f766e',
          borderRadius: 6
        }]
      },
      options: this.opcionesBaseGrafico()
    };

    this.chartEmitidos?.destroy();
    this.chartEmitidos = new Chart(canvas, config);
  }

  private renderizarTicketsHora(): void {
    const canvas = this.ticketsHoraChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const datosPorHora = new Map(this.emitidosPorHora().map(item => [item.hour, item.issuedTickets]));
    const horas = Array.from({ length: 24 }, (_, index) => index);
    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        labels: horas.map(hora => `${hora.toString().padStart(2, '0')}:00`),
        datasets: [{
          label: 'Tickets emitidos',
          data: horas.map(hora => datosPorHora.get(hora) ?? 0),
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37, 99, 235, 0.14)',
          fill: true,
          tension: 0.35,
          pointRadius: 2,
          pointHoverRadius: 5
        }]
      },
      options: this.opcionesBaseGrafico()
    };

    this.chartTicketsHora?.destroy();
    this.chartTicketsHora = new Chart(canvas, config);
  }

  private renderizarTiempos(): void {
    const canvas = this.tiemposChart?.nativeElement;
    const tiempos = this.tiemposPromedio();
    if (!canvas || !tiempos) {
      return;
    }

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: ['Espera', 'Atencion', 'Total'],
        datasets: [{
          label: 'Minutos promedio',
          data: [
            this.segundosAMinutos(tiempos.averageWaitingSeconds),
            this.segundosAMinutos(tiempos.averageServiceSeconds),
            this.segundosAMinutos(tiempos.averageTotalSeconds)
          ],
          backgroundColor: ['#0f766e', '#2563eb', '#7c3aed'],
          borderRadius: 6
        }]
      },
      options: this.opcionesBaseGrafico()
    };

    this.chartTiempos?.destroy();
    this.chartTiempos = new Chart(canvas, config);
  }

  private renderizarResultados(): void {
    const canvas = this.resultadosChart?.nativeElement;
    const resultados = this.resultados();
    if (!canvas || !resultados) {
      return;
    }

    const valores = [
      resultados.waitingTickets,
      resultados.calledTickets,
      resultados.inServiceTickets,
      resultados.completedTickets,
      resultados.noShowTickets,
      resultados.cancelledTickets,
      resultados.transferredTickets
    ];
    const sinDatos = valores.every(valor => valor === 0);

    const config: ChartConfiguration<'doughnut'> = {
      type: 'doughnut',
      data: {
        labels: sinDatos
          ? ['Sin datos']
          : ['En espera', 'Llamados', 'En atencion', 'Completados', 'No-show', 'Cancelados', 'Transferidos'],
        datasets: [{
          data: sinDatos ? [1] : valores,
          backgroundColor: sinDatos
            ? ['#cbd5e1']
            : ['#94a3b8', '#0ea5e9', '#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed'],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, color: '#475569' }
          }
        }
      }
    };

    this.chartResultados?.destroy();
    this.chartResultados = new Chart(canvas, config);
  }

  private renderizarSlaFilas(): void {
    const canvas = this.slaFilasChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const datos = this.slaFilas()
      .filter(item => item.eligibleTickets > 0)
      .sort((left, right) => left.complianceRate - right.complianceRate)
      .slice(0, 10);

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: datos.map(item => item.queueName),
        datasets: [{
          label: 'Cumplimiento SLA',
          data: datos.map(item => item.complianceRate),
          backgroundColor: datos.map(item => this.colorSla(item.status)),
          borderRadius: 6
        }]
      },
      options: {
        ...this.opcionesBaseGrafico(),
        indexAxis: 'y',
        scales: {
          x: {
            min: 0,
            max: 100,
            grid: { color: '#e2e8f0' },
            ticks: {
              color: '#64748b',
              callback: value => `${value}%`
            }
          },
          y: {
            grid: { display: false },
            ticks: { color: '#64748b' }
          }
        },
        plugins: {
          ...this.opcionesBaseGrafico()?.plugins,
          tooltip: {
            callbacks: {
              afterLabel: context => {
                const item = datos[context.dataIndex];
                return `${item.withinSlaTickets}/${item.eligibleTickets} dentro del objetivo`;
              }
            }
          }
        }
      }
    };

    this.chartSlaFilas?.destroy();
    this.chartSlaFilas = new Chart(canvas, config);
  }

  private renderizarBacklogFilas(): void {
    const canvas = this.backlogFilasChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const datos = [...this.backlogFilas()]
      .sort((left, right) => right.totalOpenTickets - left.totalOpenTickets)
      .slice(0, 10);

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: datos.map(item => item.queueName),
        datasets: [
          {
            label: 'En espera',
            data: datos.map(item => item.waitingTickets),
            backgroundColor: '#94a3b8',
            borderRadius: 5
          },
          {
            label: 'Llamados',
            data: datos.map(item => item.calledTickets),
            backgroundColor: '#0ea5e9',
            borderRadius: 5
          },
          {
            label: 'En atencion',
            data: datos.map(item => item.inServiceTickets),
            backgroundColor: '#2563eb',
            borderRadius: 5
          }
        ]
      },
      options: {
        ...this.opcionesBaseGrafico(),
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: { color: '#64748b' }
          },
          y: {
            stacked: true,
            beginAtZero: true,
            grid: { color: '#e2e8f0' },
            ticks: { color: '#64748b' }
          }
        }
      }
    };

    this.chartBacklogFilas?.destroy();
    this.chartBacklogFilas = new Chart(canvas, config);
  }

  private renderizarEsperaFilas(): void {
    const canvas = this.esperaFilasChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const datos = this.esperaFilas()
      .filter(item => item.averageWaitingSeconds !== null)
      .sort((left, right) =>
        (right.averageWaitingSeconds ?? 0) - (left.averageWaitingSeconds ?? 0)
      )
      .slice(0, 10);

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: datos.map(item => item.queueName),
        datasets: [{
          label: 'Minutos promedio',
          data: datos.map(item => this.segundosAMinutos(item.averageWaitingSeconds)),
          backgroundColor: '#f59e0b',
          borderRadius: 6
        }]
      },
      options: {
        ...this.opcionesBaseGrafico(),
        indexAxis: 'y'
      }
    };

    this.chartEsperaFilas?.destroy();
    this.chartEsperaFilas = new Chart(canvas, config);
  }

  private renderizarAusentesCancelados(): void {
    const canvas = this.ausentesCanceladosChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const datos = this.resultadosFilaServicio()
      .filter(item => item.noShowTickets > 0 || item.cancelledTickets > 0)
      .sort((left, right) =>
        (right.noShowTickets + right.cancelledTickets) - (left.noShowTickets + left.cancelledTickets)
      )
      .slice(0, 10);

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: datos.map(item => `${item.queueName} / ${item.serviceName}`),
        datasets: [
          {
            label: 'No-show',
            data: datos.map(item => item.noShowTickets),
            backgroundColor: '#f59e0b',
            borderRadius: 5
          },
          {
            label: 'Cancelados',
            data: datos.map(item => item.cancelledTickets),
            backgroundColor: '#dc2626',
            borderRadius: 5
          }
        ]
      },
      options: {
        ...this.opcionesBaseGrafico(),
        indexAxis: 'y',
        scales: {
          x: {
            stacked: true,
            grid: { color: '#e2e8f0' },
            ticks: { color: '#64748b' }
          },
          y: {
            stacked: true,
            grid: { display: false },
            ticks: { color: '#64748b' }
          }
        }
      }
    };

    this.chartAusentesCancelados?.destroy();
    this.chartAusentesCancelados = new Chart(canvas, config);
  }

  private renderizarEmbudo(): void {
    const canvas = this.embudoChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const datos = this.embudoAtencion();
    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: datos.map(item => item.label),
        datasets: [{
          label: 'Tickets',
          data: datos.map(item => item.value),
          backgroundColor: ['#0f766e', '#0ea5e9', '#2563eb', '#16a34a'],
          borderRadius: 6
        }]
      },
      options: this.opcionesBaseGrafico()
    };

    this.chartEmbudo?.destroy();
    this.chartEmbudo = new Chart(canvas, config);
  }

  private renderizarOcupacion(): void {
    const canvas = this.ocupacionChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const sesiones = this.sesionesActivas();
    const pausadas = sesiones.filter(sesion => sesion.isPaused).length;
    const operativas = Math.max(0, sesiones.length - pausadas);
    const sinDatos = sesiones.length === 0;

    const config: ChartConfiguration<'doughnut'> = {
      type: 'doughnut',
      data: {
        labels: sinDatos ? ['Sin sesiones'] : ['Operativas', 'En pausa'],
        datasets: [{
          data: sinDatos ? [1] : [operativas, pausadas],
          backgroundColor: sinDatos ? ['#cbd5e1'] : ['#16a34a', '#f59e0b'],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, color: '#475569' }
          }
        }
      }
    };

    this.chartOcupacion?.destroy();
    this.chartOcupacion = new Chart(canvas, config);
  }

  private renderizarProductividad(): void {
    const canvas = this.productividadChart?.nativeElement;
    if (!canvas) {
      return;
    }

    const datos = this.productividadAgrupada();
    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: datos.map(item => item.staffDisplayName),
        datasets: [
          {
            label: 'Completados',
            data: datos.map(item => item.completedTickets),
            backgroundColor: '#16a34a',
            borderRadius: 5
          },
          {
            label: 'No-show',
            data: datos.map(item => item.noShowTickets),
            backgroundColor: '#f59e0b',
            borderRadius: 5
          },
          {
            label: 'Cancelados',
            data: datos.map(item => item.cancelledTickets),
            backgroundColor: '#dc2626',
            borderRadius: 5
          },
          {
            label: 'Transferidos',
            data: datos.map(item => item.transferredTickets),
            backgroundColor: '#7c3aed',
            borderRadius: 5
          }
        ]
      },
      options: {
        ...this.opcionesBaseGrafico(),
        indexAxis: 'y',
        scales: {
          x: {
            stacked: true,
            grid: { color: '#e2e8f0' },
            ticks: { color: '#64748b' }
          },
          y: {
            stacked: true,
            grid: { display: false },
            ticks: { color: '#64748b' }
          }
        },
        plugins: {
          ...this.opcionesBaseGrafico()?.plugins,
          tooltip: {
            callbacks: {
              afterLabel: context => {
                const item = datos[context.dataIndex];
                return item.queueCount > 1
                  ? `${item.queueCount} filas agrupadas`
                  : '1 fila';
              }
            }
          }
        }
      }
    };

    this.chartProductividad?.destroy();
    this.chartProductividad = new Chart(canvas, config);
  }

  private opcionesBaseGrafico(): any {
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          labels: { color: '#475569' }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: '#64748b' }
        },
        y: {
          beginAtZero: true,
          grid: { color: '#e2e8f0' },
          ticks: { color: '#64748b' }
        }
      }
    };
  }

  private destruirGraficos(): void {
    this.chartEmitidos?.destroy();
    this.chartTicketsHora?.destroy();
    this.chartTiempos?.destroy();
    this.chartResultados?.destroy();
    this.chartSlaFilas?.destroy();
    this.chartBacklogFilas?.destroy();
    this.chartEsperaFilas?.destroy();
    this.chartAusentesCancelados?.destroy();
    this.chartEmbudo?.destroy();
    this.chartOcupacion?.destroy();
    this.chartProductividad?.destroy();
  }

  private refrescarSiAfecta(evento: TicketIssuedRealtimeDTO | TicketUpdatedRealtimeDTO | TicketCalledRealtimeDTO): void {
    if (this.coincideConFiltros(evento.branchId, evento.queueId, evento.serviceId)) {
      this.programarRefreshRealtime();
    }
  }

  private refrescarSiAfectaTransferencia(evento: TicketTransferredRealtimeDTO): void {
    const serviceId = this.serviceIdFiltro();
    const queueId = this.queueIdFiltro();
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);

    if (branchId && branchId !== evento.branchId) {
      return;
    }

    const coincideQueue = !queueId || queueId === evento.fromQueueId || queueId === evento.toQueueId;
    const coincideService = !serviceId || serviceId === evento.fromServiceId || serviceId === evento.toServiceId;
    if (coincideQueue && coincideService) {
      this.programarRefreshRealtime();
    }
  }

  private refrescarOperacionSiAfecta(
    evento:
      CounterSessionOpenedRealtimeDTO |
      CounterSessionClosedRealtimeDTO |
      CounterSessionPausedRealtimeDTO |
      CounterSessionResumedRealtimeDTO |
      QueuePausedRealtimeDTO |
      QueueResumedRealtimeDTO |
      DeviceStatusRealtimeDTO
  ): void {
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
    const queueId = this.queueIdFiltro();
    const queueIdEvento = 'queueId' in evento ? evento.queueId : null;

    if (branchId && branchId !== evento.branchId) {
      return;
    }

    if (queueId && (!queueIdEvento || queueId !== queueIdEvento)) {
      return;
    }

    this.programarRefreshRealtime();
  }

  private coincideConFiltros(branchIdEvento: number, queueIdEvento: number, serviceIdEvento: number): boolean {
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
    const queueId = this.queueIdFiltro();
    const serviceId = this.serviceIdFiltro();

    return (!branchId || branchId === branchIdEvento) &&
      (!queueId || queueId === queueIdEvento) &&
      (!serviceId || serviceId === serviceIdEvento);
  }

  private programarRefreshRealtime(): void {
    if (this.realtimeRefreshTimer) {
      clearTimeout(this.realtimeRefreshTimer);
    }

    this.realtimeRefreshTimer = setTimeout(() => {
      this.realtimeRefreshTimer = null;
      this.cargarDashboard(true);
    }, 700);
  }

  private sincronizarRealtime(): void {
    const branchId = this.normalizarNumero(this.filtrosForm.controls.branchId.value);
    const queueId = this.queueIdFiltro();
    const siguiente = branchId
      ? queueId
        ? { tipo: 'queue' as const, branchId, queueId }
        : { tipo: 'branch' as const, branchId }
      : this.crearSuscripcionTodasLasSedes();

    if (this.mismaSuscripcionRealtime(this.realtimeActual, siguiente)) {
      return;
    }

    const anterior = this.realtimeActual;
    this.realtimeActual = siguiente;
    this.salirRealtime(anterior);
    this.entrarRealtime(siguiente);
  }

  private mismaSuscripcionRealtime(
    actual: RealtimeDashboardSubscription | null,
    siguiente: RealtimeDashboardSubscription | null
  ): boolean {
    if (!actual || !siguiente) {
      return actual === siguiente;
    }

    if (actual.tipo !== siguiente.tipo) {
      return false;
    }

    if (actual.tipo === 'all-branches' && siguiente.tipo === 'all-branches') {
      return actual.branchIds.length === siguiente.branchIds.length &&
        actual.branchIds.every((branchId, index) => branchId === siguiente.branchIds[index]);
    }

    if (actual.tipo === 'branch' && siguiente.tipo === 'branch') {
      return actual.branchId === siguiente.branchId;
    }

    return actual.tipo === 'queue' &&
      siguiente.tipo === 'queue' &&
      actual.branchId === siguiente.branchId &&
      actual.queueId === siguiente.queueId;
  }

  private entrarRealtime(suscripcion: RealtimeDashboardSubscription | null): void {
    if (!suscripcion) {
      return;
    }

    const promesa = suscripcion.tipo === 'all-branches'
      ? Promise.all(suscripcion.branchIds.map(branchId => this.turnosRealtimeService.unirSede(branchId))).then(() => undefined)
      : suscripcion.tipo === 'branch'
        ? this.turnosRealtimeService.unirSede(suscripcion.branchId)
        : this.turnosRealtimeService.unirFila(suscripcion.branchId, suscripcion.queueId);

    void promesa.catch(error => this.manejarErrorRealtime(error));
  }

  private salirRealtime(suscripcion: RealtimeDashboardSubscription | null): void {
    if (!suscripcion) {
      return;
    }

    const promesa = suscripcion.tipo === 'all-branches'
      ? Promise.all(suscripcion.branchIds.map(branchId => this.turnosRealtimeService.salirSede(branchId))).then(() => undefined)
      : suscripcion.tipo === 'branch'
        ? this.turnosRealtimeService.salirSede(suscripcion.branchId)
        : this.turnosRealtimeService.salirFila(suscripcion.branchId, suscripcion.queueId);

    void promesa.catch(error => this.manejarErrorRealtime(error));
  }

  private crearSuscripcionTodasLasSedes(): RealtimeDashboardSubscription | null {
    const branchIds = this.sucursales()
      .map(sucursal => Number(sucursal.value))
      .filter(value => Number.isFinite(value) && value > 0)
      .sort((left, right) => left - right);

    return branchIds.length > 0
      ? { tipo: 'all-branches', branchIds }
      : null;
  }

  private liberarRealtime(): void {
    const actual = this.realtimeActual;
    this.realtimeActual = null;
    this.salirRealtime(actual);
  }

  private manejarErrorRealtime(error: unknown): void {
    const mensaje = error instanceof Error ? error.message : 'No se pudo conectar con realtime.';
    this.mensaje.set(`Realtime no disponible: ${mensaje}`);
  }

  private servicioFilaSeleccionado(): QueueServiceSelectOptionDTO | null {
    const queueServiceId = this.normalizarNumero(this.filtrosForm.controls.queueServiceId.value);
    if (!queueServiceId) {
      return null;
    }

    return this.servicios().find(servicio => servicio.queueServiceId === queueServiceId) ?? null;
  }

  private queueIdFiltro(): number | null {
    return this.servicioFilaSeleccionado()?.queueId ??
      this.normalizarNumero(this.filtrosForm.controls.queueId.value);
  }

  private serviceIdFiltro(): number | null {
    return this.servicioFilaSeleccionado()?.serviceId ?? null;
  }

  private slaWaitingMinutesFiltro(): number {
    const valor = this.normalizarNumero(this.filtrosForm.controls.slaWaitingMinutes.value);
    return valor && valor > 0 ? valor : 10;
  }

  private colorSla(status: string): string {
    if (status === 'GOOD') {
      return '#16a34a';
    }

    if (status === 'WARNING') {
      return '#f59e0b';
    }

    if (status === 'CRITICAL') {
      return '#dc2626';
    }

    return '#94a3b8';
  }

  private segundosAMinutos(segundos: number | null): number {
    return segundos ? Number((segundos / 60).toFixed(2)) : 0;
  }

  private formatearFecha(fecha: string): string {
    const partes = fecha.slice(0, 10).split('-');
    return partes.length === 3 ? `${partes[2]}/${partes[1]}` : fecha;
  }

  private desplazarDias(fecha: Date, dias: number): Date {
    const copia = new Date(fecha);
    copia.setDate(copia.getDate() + dias);
    return copia;
  }

  private fechaLocalISO(fecha: Date): string {
    const local = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 10);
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
}
