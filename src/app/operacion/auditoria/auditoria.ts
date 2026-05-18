import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { SelectBuscador } from '../../compartidos/componentes/select-buscador/select-buscador';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { SeguridadService } from '../../seguridad/seguridad.service';
import { AuditoriaDTO, LineaTiempoOperacionalDTO, SelectOptionDTO } from '../operacion';
import { OperacionService } from '../operacion.service';

type VistaAuditoria = 'LINEA_TIEMPO' | 'BITACORA';
type RangoRapidoAuditoria = 'HOY' | '24H' | '7D';

@Component({
  selector: 'app-auditoria',
  imports: [DatePipe, ReactiveFormsModule, MostrarErrores, SelectBuscador],
  templateUrl: './auditoria.html',
  styleUrl: './auditoria.css'
})
export class Auditoria implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private operacionService = inject(OperacionService);
  private seguridadService = inject(SeguridadService);
  private subscription = new Subscription();

  sucursales = signal<SelectOptionDTO[]>([]);
  funcionariosLineaTiempo = signal<SelectOptionDTO[]>([]);
  funcionariosBitacora = signal<SelectOptionDTO[]>([]);
  lineaTiempo = signal<LineaTiempoOperacionalDTO[]>([]);
  registros = signal<AuditoriaDTO[]>([]);
  vistaActiva = signal<VistaAuditoria>('LINEA_TIEMPO');
  detalleLineaTiempo = signal<LineaTiempoOperacionalDTO | null>(null);
  detalle = signal<AuditoriaDTO | null>(null);
  seleccionLineaTiempo = signal<Set<string>>(new Set());
  seleccionBitacora = signal<Set<number>>(new Set());
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargandoOpciones = signal(false);
  cargandoLineaTiempo = signal(false);
  cargando = signal(false);
  cargandoDetalle = signal(false);
  paginaLineaTiempo = signal(1);
  totalLineaTiempo = signal(0);
  totalPaginasLineaTiempo = signal(0);
  pagina = signal(1);
  totalCount = signal(0);
  totalPages = signal(0);
  readonly pageSize = 20;
  readonly pageSizeLineaTiempo = 15;
  readonly eventosCriticosPagina = computed(() =>
    this.lineaTiempo().filter(evento => evento.severity.toUpperCase() === 'ERROR').length
  );
  readonly eventosAdvertenciaPagina = computed(() =>
    this.lineaTiempo().filter(evento => evento.severity.toUpperCase() === 'WARNING').length
  );

  totalSeleccionLineaTiempo = signal(0);
  totalSeleccionBitacora = signal(0);

  lineaTiempoForm = this.fb.group({
    branchId: [''],
    ticketCode: [''],
    ticketId: [''],
    counterSessionId: [''],
    deviceType: [''],
    deviceCode: [''],
    deviceId: [''],
    staffId: [''],
    occurredFrom: [''],
    occurredTo: [''],
    search: ['']
  });

  filtrosForm = this.fb.group({
    branchId: [''],
    ticketCode: [''],
    deviceCode: [''],
    entityName: [''],
    entityId: [''],
    actionName: [''],
    staffId: [''],
    occurredFrom: [''],
    occurredTo: [''],
    search: ['']
  });

  ngOnInit(): void {
    this.subscription.add(
      this.filtrosForm.controls.branchId.valueChanges.subscribe(value => {
        const branchId = this.normalizarNumero(value);
        this.filtrosForm.controls.staffId.setValue('', { emitEvent: false });
        this.cargarFuncionariosBitacora(branchId);
      })
    );

    this.subscription.add(
      this.lineaTiempoForm.controls.branchId.valueChanges.subscribe(value => {
        this.lineaTiempoForm.controls.staffId.setValue('', { emitEvent: false });
        this.cargarFuncionariosLineaTiempo(this.normalizarNumero(value));
      })
    );

    this.cargarOpcionesIniciales();
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }

  cambiarVista(vista: VistaAuditoria): void {
    this.vistaActiva.set(vista);
  }

  aplicarRangoRapidoLineaTiempo(rango: RangoRapidoAuditoria): void {
    const { desde, hasta } = this.crearRango(rango);
    this.lineaTiempoForm.patchValue({
      occurredFrom: desde,
      occurredTo: hasta
    });
    this.buscarLineaTiempo();
  }

  aplicarRangoRapidoBitacora(rango: RangoRapidoAuditoria): void {
    const { desde, hasta } = this.crearRango(rango);
    this.filtrosForm.patchValue({
      occurredFrom: desde,
      occurredTo: hasta
    });
    this.buscar();
  }

  buscar(): void {
    this.pagina.set(1);
    this.cargarRegistros();
  }

  limpiar(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosForm.reset({
      branchId,
      ticketCode: '',
      deviceCode: '',
      entityName: '',
      entityId: '',
      actionName: '',
      staffId: '',
      occurredFrom: '',
      occurredTo: '',
      search: ''
    });
    this.buscar();
  }

  buscarLineaTiempo(): void {
    this.paginaLineaTiempo.set(1);
    this.cargarLineaTiempo();
  }

  limpiarLineaTiempo(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.lineaTiempoForm.reset({
      branchId,
      ticketCode: '',
      ticketId: '',
      counterSessionId: '',
      deviceType: '',
      deviceCode: '',
      deviceId: '',
      staffId: '',
      occurredFrom: '',
      occurredTo: '',
      search: ''
    });
    this.buscarLineaTiempo();
  }

  alternarSeleccionLineaTiempo(evento: LineaTiempoOperacionalDTO, seleccionado: boolean): void {
    this.seleccionLineaTiempo.update(actual => {
      const siguiente = new Set(actual);
      if (seleccionado) {
        siguiente.add(evento.eventId);
      } else {
        siguiente.delete(evento.eventId);
      }

      this.totalSeleccionLineaTiempo.set(siguiente.size);
      return siguiente;
    });
  }

  alternarSeleccionPaginaLineaTiempo(seleccionado: boolean): void {
    this.seleccionLineaTiempo.update(actual => {
      const siguiente = new Set(actual);
      this.lineaTiempo().forEach(evento => {
        if (seleccionado) {
          siguiente.add(evento.eventId);
        } else {
          siguiente.delete(evento.eventId);
        }
      });

      this.totalSeleccionLineaTiempo.set(siguiente.size);
      return siguiente;
    });
  }

  estaSeleccionadoLineaTiempo(evento: LineaTiempoOperacionalDTO): boolean {
    return this.seleccionLineaTiempo().has(evento.eventId);
  }

  todosLineaTiempoSeleccionados(): boolean {
    return this.lineaTiempo().length > 0 && this.lineaTiempo().every(evento => this.estaSeleccionadoLineaTiempo(evento));
  }

  limpiarSeleccionLineaTiempo(): void {
    this.seleccionLineaTiempo.set(new Set());
    this.totalSeleccionLineaTiempo.set(0);
  }

  exportarLineaTiempoSeleccionada(): void {
    const eventos = this.lineaTiempoSeleccionada();
    if (eventos.length === 0) {
      return;
    }

    this.descargarCsv(this.csvLineaTiempo(eventos), `linea-tiempo-auditoria-${this.fechaActual()}.csv`);
    this.mensaje.set(`${eventos.length} eventos exportados.`);
  }

  alternarSeleccionBitacora(registro: AuditoriaDTO, seleccionado: boolean): void {
    this.seleccionBitacora.update(actual => {
      const siguiente = new Set(actual);
      if (seleccionado) {
        siguiente.add(registro.auditLogId);
      } else {
        siguiente.delete(registro.auditLogId);
      }

      this.totalSeleccionBitacora.set(siguiente.size);
      return siguiente;
    });
  }

  alternarSeleccionPaginaBitacora(seleccionado: boolean): void {
    this.seleccionBitacora.update(actual => {
      const siguiente = new Set(actual);
      this.registros().forEach(registro => {
        if (seleccionado) {
          siguiente.add(registro.auditLogId);
        } else {
          siguiente.delete(registro.auditLogId);
        }
      });

      this.totalSeleccionBitacora.set(siguiente.size);
      return siguiente;
    });
  }

  estaSeleccionadoBitacora(registro: AuditoriaDTO): boolean {
    return this.seleccionBitacora().has(registro.auditLogId);
  }

  todosBitacoraSeleccionados(): boolean {
    return this.registros().length > 0 && this.registros().every(registro => this.estaSeleccionadoBitacora(registro));
  }

  limpiarSeleccionBitacora(): void {
    this.seleccionBitacora.set(new Set());
    this.totalSeleccionBitacora.set(0);
  }

  exportarBitacoraSeleccionada(): void {
    const registros = this.bitacoraSeleccionada();
    if (registros.length === 0) {
      return;
    }

    this.descargarCsv(this.csvBitacora(registros), `bitacora-auditoria-${this.fechaActual()}.csv`);
    this.mensaje.set(`${registros.length} registros exportados.`);
  }

  paginaAnteriorLineaTiempo(): void {
    if (this.paginaLineaTiempo() <= 1) {
      return;
    }

    this.paginaLineaTiempo.update(valor => valor - 1);
    this.cargarLineaTiempo();
  }

  paginaSiguienteLineaTiempo(): void {
    if (this.paginaLineaTiempo() >= this.totalPaginasLineaTiempo()) {
      return;
    }

    this.paginaLineaTiempo.update(valor => valor + 1);
    this.cargarLineaTiempo();
  }

  paginaAnterior(): void {
    if (this.pagina() <= 1) {
      return;
    }

    this.pagina.update(valor => valor - 1);
    this.cargarRegistros();
  }

  paginaSiguiente(): void {
    if (this.pagina() >= this.totalPages()) {
      return;
    }

    this.pagina.update(valor => valor + 1);
    this.cargarRegistros();
  }

  abrirDetalle(registro: AuditoriaDTO): void {
    this.cargandoDetalle.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.obtenerAuditoriaPorId(registro.auditLogId).subscribe({
      next: detalle => {
        this.detalle.set(detalle);
        this.cargandoDetalle.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoDetalle.set(false);
      }
    });
  }

  cerrarDetalle(): void {
    this.detalle.set(null);
  }

  abrirDetalleLineaTiempo(evento: LineaTiempoOperacionalDTO): void {
    this.detalleLineaTiempo.set(evento);
  }

  cerrarDetalleLineaTiempo(): void {
    this.detalleLineaTiempo.set(null);
  }

  dataJsonFormateado(registro: AuditoriaDTO | null): string {
    if (!registro?.dataJson) {
      return 'Sin datos registrados.';
    }

    try {
      return JSON.stringify(JSON.parse(registro.dataJson), null, 2);
    } catch {
      return registro.dataJson;
    }
  }

  dataJsonLineaTiempo(evento: LineaTiempoOperacionalDTO | null): string {
    if (!evento?.dataJson) {
      return 'Sin datos tecnicos registrados.';
    }

    try {
      return JSON.stringify(JSON.parse(evento.dataJson), null, 2);
    } catch {
      return evento.dataJson;
    }
  }

  claseSeveridad(severity: string): string {
    const normalizada = severity.toUpperCase();
    if (normalizada === 'ERROR') {
      return 'severity severity--error';
    }

    if (normalizada === 'WARNING') {
      return 'severity severity--warning';
    }

    return 'severity severity--info';
  }

  etiquetaSeveridad(severity: string): string {
    const normalizada = severity.toUpperCase();
    if (normalizada === 'ERROR') {
      return 'Critico';
    }

    if (normalizada === 'WARNING') {
      return 'Atencion';
    }

    return 'Informativo';
  }

  etiquetaCategoria(category: string): string {
    const etiquetas: Record<string, string> = {
      ticket: 'Ticket',
      session: 'Ventanilla',
      queue: 'Fila',
      device: 'Dispositivo',
      realtime: 'SignalR',
      printing: 'Impresion',
      audit: 'Sistema'
    };

    return etiquetas[category] ?? category;
  }

  contextoPrincipal(evento: LineaTiempoOperacionalDTO): string {
    if (evento.ticketCode) {
      return `Ticket ${evento.ticketCode}`;
    }

    if (evento.counterName) {
      return evento.counterName;
    }

    if (evento.queueName) {
      return evento.queueName;
    }

    if (evento.deviceCode) {
      return evento.deviceCode;
    }

    return evento.entityName || evento.source;
  }

  private cargarOpcionesIniciales(): void {
    this.cargandoOpciones.set(true);
    this.operacionService.obtenerSucursales().subscribe({
      next: sucursales => {
        this.sucursales.set(sucursales);
        this.aplicarSedePredeterminada();
        this.cargarFuncionariosLineaTiempo(this.normalizarNumero(this.lineaTiempoForm.controls.branchId.value));
        this.cargarFuncionariosBitacora(this.normalizarNumero(this.filtrosForm.controls.branchId.value));
        this.cargandoOpciones.set(false);
        this.cargarLineaTiempo();
        this.cargarRegistros();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  private cargarFuncionariosLineaTiempo(branchId: number | null): void {
    this.operacionService.obtenerFuncionarios(branchId).subscribe({
      next: funcionarios => this.funcionariosLineaTiempo.set(funcionarios),
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private cargarFuncionariosBitacora(branchId: number | null): void {
    this.operacionService.obtenerFuncionarios(branchId).subscribe({
      next: funcionarios => this.funcionariosBitacora.set(funcionarios),
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private aplicarSedePredeterminada(): void {
    if (!this.seguridadService.debePreseleccionarSede()) {
      return;
    }

    const branchId = this.seguridadService.valorSedePredeterminada();
    if (!this.filtrosForm.controls.branchId.value) {
      this.filtrosForm.patchValue({ branchId }, { emitEvent: false });
    }
    if (!this.lineaTiempoForm.controls.branchId.value) {
      this.lineaTiempoForm.patchValue({ branchId }, { emitEvent: false });
    }
  }

  private cargarLineaTiempo(): void {
    this.cargandoLineaTiempo.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.obtenerLineaTiempoOperacional({
      page: this.paginaLineaTiempo(),
      pageSize: this.pageSizeLineaTiempo,
      branchId: this.normalizarNumero(this.lineaTiempoForm.controls.branchId.value),
      ticketId: this.normalizarNumero(this.lineaTiempoForm.controls.ticketId.value),
      ticketCode: this.normalizarCodigo(this.lineaTiempoForm.controls.ticketCode.value),
      counterSessionId: this.normalizarNumero(this.lineaTiempoForm.controls.counterSessionId.value),
      deviceType: this.normalizarTexto(this.lineaTiempoForm.controls.deviceType.value),
      deviceId: this.normalizarNumero(this.lineaTiempoForm.controls.deviceId.value),
      deviceCode: this.normalizarCodigo(this.lineaTiempoForm.controls.deviceCode.value),
      staffId: this.normalizarNumero(this.lineaTiempoForm.controls.staffId.value),
      occurredFrom: this.normalizarTexto(this.lineaTiempoForm.controls.occurredFrom.value),
      occurredTo: this.normalizarTexto(this.lineaTiempoForm.controls.occurredTo.value),
      search: this.normalizarTexto(this.lineaTiempoForm.controls.search.value)
    }).subscribe({
      next: resultado => {
        this.lineaTiempo.set(resultado.items);
        this.totalLineaTiempo.set(resultado.totalCount);
        this.totalPaginasLineaTiempo.set(resultado.totalPages);
        this.limpiarSeleccionLineaTiempo();
        this.cargandoLineaTiempo.set(false);
      },
      error: error => {
        this.lineaTiempo.set([]);
        this.totalLineaTiempo.set(0);
        this.totalPaginasLineaTiempo.set(0);
        this.errores.set(extraerErrores(error));
        this.cargandoLineaTiempo.set(false);
      }
    });
  }

  private cargarRegistros(): void {
    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.operacionService.obtenerAuditoria({
      page: this.pagina(),
      pageSize: this.pageSize,
      branchId: this.normalizarNumero(this.filtrosForm.controls.branchId.value),
      entityName: this.normalizarTexto(this.filtrosForm.controls.entityName.value),
      entityId: this.normalizarTexto(this.filtrosForm.controls.entityId.value),
      actionName: this.normalizarTexto(this.filtrosForm.controls.actionName.value),
      ticketCode: this.normalizarCodigo(this.filtrosForm.controls.ticketCode.value),
      deviceCode: this.normalizarCodigo(this.filtrosForm.controls.deviceCode.value),
      staffId: this.normalizarNumero(this.filtrosForm.controls.staffId.value),
      occurredFrom: this.normalizarTexto(this.filtrosForm.controls.occurredFrom.value),
      occurredTo: this.normalizarTexto(this.filtrosForm.controls.occurredTo.value),
      search: this.normalizarTexto(this.filtrosForm.controls.search.value)
    }).subscribe({
      next: resultado => {
        this.registros.set(resultado.items);
        this.totalCount.set(resultado.totalCount);
        this.totalPages.set(resultado.totalPages);
        this.limpiarSeleccionBitacora();
        this.cargando.set(false);
      },
      error: error => {
        this.registros.set([]);
        this.totalCount.set(0);
        this.totalPages.set(0);
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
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

  private normalizarTexto(valor: unknown): string | null {
    if (typeof valor !== 'string') {
      return null;
    }

    const texto = valor.trim();
    return texto ? texto : null;
  }

  private normalizarCodigo(valor: unknown): string | null {
    const texto = this.normalizarTexto(valor);
    return texto ? texto.toUpperCase() : null;
  }

  private lineaTiempoSeleccionada(): LineaTiempoOperacionalDTO[] {
    const seleccion = this.seleccionLineaTiempo();
    return this.lineaTiempo().filter(evento => seleccion.has(evento.eventId));
  }

  private bitacoraSeleccionada(): AuditoriaDTO[] {
    const seleccion = this.seleccionBitacora();
    return this.registros().filter(registro => seleccion.has(registro.auditLogId));
  }

  private csvLineaTiempo(eventos: LineaTiempoOperacionalDTO[]): string {
    const encabezados = [
      'fecha',
      'categoria',
      'severidad',
      'titulo',
      'descripcion',
      'referencia',
      'sucursal',
      'funcionario',
      'ticketId',
      'ticket',
      'sesion',
      'modulo',
      'fila',
      'servicio',
      'dispositivo',
      'origen'
    ];
    const filas = eventos.map(evento => [
      evento.occurredAt,
      this.etiquetaCategoria(evento.category),
      this.etiquetaSeveridad(evento.severity),
      evento.title,
      evento.description ?? '',
      this.contextoPrincipal(evento),
      evento.branchName ?? '',
      evento.staffDisplayName ?? '',
      evento.ticketId ?? '',
      evento.ticketCode ?? '',
      evento.counterSessionId ?? '',
      evento.counterName ?? '',
      evento.queueName ?? '',
      evento.serviceName ?? '',
      evento.deviceCode ?? evento.deviceId ?? '',
      evento.source
    ]);

    return this.crearCsv(encabezados, filas);
  }

  private csvBitacora(registros: AuditoriaDTO[]): string {
    const encabezados = ['id', 'fecha', 'sucursal', 'entidad', 'idEntidad', 'accion', 'funcionario'];
    const filas = registros.map(registro => [
      registro.auditLogId,
      registro.occurredAt,
      registro.branchName ?? '',
      registro.entityName,
      registro.entityId ?? '',
      registro.actionName,
      registro.staffDisplayName ?? ''
    ]);

    return this.crearCsv(encabezados, filas);
  }

  private crearCsv(encabezados: string[], filas: unknown[][]): string {
    return [
      encabezados.join(';'),
      ...filas.map(fila => fila.map(valor => this.escaparCsv(valor)).join(';'))
    ].join('\n');
  }

  private escaparCsv(valor: unknown): string {
    const texto = String(valor ?? '');
    return `"${texto.replace(/"/g, '""')}"`;
  }

  private descargarCsv(contenido: string, nombre: string): void {
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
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

  private crearRango(rango: RangoRapidoAuditoria): { desde: string; hasta: string } {
    const hasta = new Date();
    const desde = new Date(hasta);

    if (rango === 'HOY') {
      desde.setHours(0, 0, 0, 0);
    }

    if (rango === '24H') {
      desde.setHours(desde.getHours() - 24);
    }

    if (rango === '7D') {
      desde.setDate(desde.getDate() - 7);
    }

    return {
      desde: this.formatearFechaLocal(desde),
      hasta: this.formatearFechaLocal(hasta)
    };
  }

  private formatearFechaLocal(fecha: Date): string {
    const local = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 16);
  }
}
