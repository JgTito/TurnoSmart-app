import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, FormGroup, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Subscription, combineLatest, forkJoin } from 'rxjs';
import {
  ModalMensaje,
  ModalMensajeTipo
} from '../compartidos/componentes/modal-mensaje/modal-mensaje';
import { MostrarErrores } from '../compartidos/componentes/mostrar-errores/mostrar-errores';
import {
  SelectBuscador,
  SelectBuscadorOption
} from '../compartidos/componentes/select-buscador/select-buscador';
import { extraerErrores } from '../compartidos/funciones/extraer-errores';
import { SeguridadService } from '../seguridad/seguridad.service';
import {
  CampoMantenedor,
  ColumnaMantenedor,
  FiltroMantenedor,
  MantenedorConfig,
  OpcionMantenedor,
  ProteccionMantenedor,
  mantenedoresPorTipo
} from './mantenedores';
import { MantenedoresService } from './mantenedores.service';

type Registro = Record<string, unknown>;
type AmbitoOpciones = 'filters' | 'form' | 'columns';

interface ModalMantenedor {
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
  selector: 'app-indice-mantenedores',
  imports: [ReactiveFormsModule, MostrarErrores, ModalMensaje, SelectBuscador],
  templateUrl: './indice-mantenedores.html',
  styleUrl: './indice-mantenedores.css'
})
export class IndiceMantenedores implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  private service = inject(MantenedoresService);
  private seguridadService = inject(SeguridadService);
  private subscription = new Subscription();
  private filtrosOpcionesSubscription = new Subscription();
  private formularioOpcionesSubscription = new Subscription();
  private queryParamsActuales: Registro = {};

  config = signal<MantenedorConfig | null>(null);
  registros = signal<Registro[]>([]);
  opciones = signal<Record<string, OpcionMantenedor[]>>({});
  errores = signal<string[]>([]);
  cargando = signal(false);
  guardando = signal(false);
  modalAbierto = signal(false);
  modalConfirmacion = signal<ModalMantenedor | null>(null);
  editando = signal<Registro | null>(null);
  seleccionados = signal<Set<string>>(new Set());
  pagina = signal(1);
  pageSize = signal(20);
  totalCount = signal(0);
  totalPages = signal(0);

  filtrosForm = this.fb.group({});
  form = this.fb.group({});

  tituloModal = computed(() => this.editando() ? 'Editar registro' : 'Nuevo registro');
  textoEliminar = computed(() => this.config()?.deleteLabel ?? 'Desactivar');
  totalSeleccionados = computed(() => this.seleccionados().size);
  todosPaginaSeleccionados = computed(() =>
    this.registrosSeleccionables().length > 0 &&
    this.registrosSeleccionables().every(registro => this.seleccionados().has(this.claveSeleccion(registro)))
  );
  hayRegistrosSeleccionables = computed(() => this.registrosSeleccionables().length > 0);
  proteccionActual = computed(() => this.config()?.protection ?? null);
  registroSistemaEditando = computed(() => this.esRegistroSistema(this.editando()));

  ngOnInit(): void {
    this.subscription.add(
      combineLatest([this.route.paramMap, this.route.queryParamMap]).subscribe(([params, queryParams]) => {
        const tipo = params.get('tipo') ?? '';
        const config = mantenedoresPorTipo.get(tipo);
        if (!config) {
          void this.router.navigate(['/404']);
          return;
        }

        this.config.set(config);
        this.queryParamsActuales = this.extraerQueryParams(config, queryParams);
        this.pagina.set(1);
        this.limpiarSeleccion();
        this.crearFormularioFiltros(config);
        this.aplicarQueryParamsAFiltros(config);
        this.crearFormularioRegistro(config);
        this.aplicarQueryParamsAFormulario(config);
        this.cargarOpciones(config);
        this.cargarRegistros();
      })
    );
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    this.filtrosOpcionesSubscription.unsubscribe();
    this.formularioOpcionesSubscription.unsubscribe();
  }

  buscar(): void {
    this.pagina.set(1);
    this.cargarRegistros();
  }

  limpiarFiltros(): void {
    const config = this.config();
    if (!config) {
      return;
    }

    this.crearFormularioFiltros(config);
    this.buscar();
  }

  alternarSeleccion(registro: Registro, seleccionado: boolean): void {
    if (!this.puedeSeleccionar(registro)) {
      return;
    }

    const clave = this.claveSeleccion(registro);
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
      this.registrosSeleccionables().forEach(registro => {
        const clave = this.claveSeleccion(registro);
        if (seleccionado) {
          siguiente.add(clave);
        } else {
          siguiente.delete(clave);
        }
      });

      return siguiente;
    });
  }

  estaSeleccionado(registro: Registro): boolean {
    return this.seleccionados().has(this.claveSeleccion(registro));
  }

  limpiarSeleccion(): void {
    this.seleccionados.set(new Set());
  }

  eliminarSeleccionados(): void {
    const config = this.config();
    const registros = this.registrosSeleccionados();
    if (!config || registros.length === 0) {
      return;
    }

    this.modalConfirmacion.set({
      tipo: 'danger',
      titulo: `${this.textoEliminar()} ${registros.length} registros`,
      mensaje: `Esta accion afectara ${registros.length} registros seleccionados de "${config.titulo}".`,
      detalles: [
        'Se procesaran solo los registros seleccionados en la pagina actual.',
        'Confirma si revisaste la seleccion.'
      ],
      textoConfirmar: this.textoEliminar(),
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarEliminacionMasiva(config, registros)
    });
  }

  exportarSeleccionados(): void {
    const config = this.config();
    const registros = this.registrosSeleccionados();
    if (!config || registros.length === 0) {
      return;
    }

    const blob = new Blob([this.crearCsvRegistros(config, registros)], { type: 'text/csv;charset=utf-8' });
    this.descargarBlob(blob, `${config.tipo}-${this.fechaActual()}.csv`);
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

  abrirNuevo(): void {
    const config = this.config();
    if (!config) {
      return;
    }

    this.editando.set(null);
    this.crearFormularioRegistro(config);
    this.aplicarQueryParamsAFormulario(config);
    this.errores.set([]);
    this.modalAbierto.set(true);
  }

  abrirEdicion(registro: Registro): void {
    const config = this.config();
    if (!config) {
      return;
    }

    this.editando.set(registro);
    this.crearFormularioRegistro(config, registro);
    this.errores.set([]);
    this.modalAbierto.set(true);
  }

  cerrarModal(): void {
    if (this.guardando()) {
      return;
    }

    this.modalAbierto.set(false);
    this.editando.set(null);
  }

  guardar(): void {
    const config = this.config();
    if (!config) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errores.set([]);

    const payload = this.construirPayload(config);
    const registro = this.editando();
    const peticion = registro
      ? this.service.actualizar(config.endpoint, this.obtenerRegistroIdPath(config, registro), payload)
      : this.service.crear(config.endpoint, payload);

    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.modalAbierto.set(false);
        this.editando.set(null);
        this.cargarRegistros();
      },
      error: error => {
        this.guardando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  eliminar(registro: Registro): void {
    const config = this.config();
    if (!config) {
      return;
    }

    if (this.eliminacionBloqueada(registro)) {
      this.modalConfirmacion.set({
        tipo: 'warning',
        titulo: 'Registro protegido',
        mensaje: 'Este registro es base del sistema y no se puede eliminar desde mantenedores.',
        detalles: [
          'Forma parte del flujo operativo de tickets.',
          'Puedes editar solo los campos visibles que no esten bloqueados.'
        ],
        textoConfirmar: 'Entendido'
      });
      return;
    }

    const nombre = String(registro['name'] ?? registro['code'] ?? 'este registro');
    this.modalConfirmacion.set({
      tipo: 'danger',
      titulo: `${this.textoEliminar()} registro`,
      mensaje: `Esta accion afectara el registro "${nombre}".`,
      detalles: ['Confirma solo si estas seguro de continuar.'],
      textoConfirmar: this.textoEliminar(),
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarEliminacion(config, registro)
    });
  }

  confirmarModalConfirmacion(): void {
    const modal = this.modalConfirmacion();
    this.modalConfirmacion.set(null);
    modal?.accionConfirmar?.();
  }

  cerrarModalConfirmacion(): void {
    this.modalConfirmacion.set(null);
  }

  opcionesCampo(campo: CampoMantenedor | FiltroMantenedor, ambito: AmbitoOpciones = 'columns'): OpcionMantenedor[] {
    if (campo.options) {
      return campo.options;
    }

    if (!campo.optionSource) {
      return [];
    }

    return this.opciones()[this.claveOpciones(campo, ambito)] ?? [];
  }

  placeholderSelect(campo: CampoMantenedor | FiltroMantenedor, ambito: AmbitoOpciones): string {
    const dependencia = this.primeraDependenciaFaltante(campo, ambito);
    if (dependencia) {
      return `Selecciona ${this.etiquetaCampoDependencia(dependencia).toLowerCase()} primero`;
    }

    return ambito === 'filters' ? 'Todos' : 'Selecciona';
  }

  usaSelectBuscador(campo: CampoMantenedor | FiltroMantenedor): boolean {
    return campo.type === 'select' && Boolean(campo.optionSource);
  }

  opcionesBuscador(
    campo: CampoMantenedor | FiltroMantenedor,
    ambito: AmbitoOpciones
  ): SelectBuscadorOption[] {
    return this.opcionesCampo(campo, ambito).map(opcion => ({
      value: opcion.valor,
      label: opcion.etiqueta
    }));
  }

  selectDependientePendiente(campo: CampoMantenedor | FiltroMantenedor, ambito: AmbitoOpciones): boolean {
    return Boolean(this.primeraDependenciaFaltante(campo, ambito));
  }

  placeholderBusqueda(campo: CampoMantenedor | FiltroMantenedor): string {
    return `Buscar ${campo.label.toLowerCase()}...`;
  }

  textoSinOpciones(campo: CampoMantenedor | FiltroMantenedor, ambito: AmbitoOpciones): string {
    const dependencia = this.primeraDependenciaFaltante(campo, ambito);
    if (dependencia) {
      return `Selecciona ${this.etiquetaCampoDependencia(dependencia).toLowerCase()} primero`;
    }

    return `Sin ${campo.label.toLowerCase()}`;
  }

  control(nombre: string): FormControl {
    return this.form.get(nombre) as FormControl;
  }

  filtroControl(nombre: string): FormControl {
    return this.filtrosForm.get(nombre) as FormControl;
  }

  valorColumna(registro: Registro, columna: ColumnaMantenedor): string {
    const valor = registro[columna.key];

    if (valor === null || valor === undefined || valor === '') {
      return '-';
    }

    if (columna.optionSource) {
      const opcion = this.opciones()[this.claveFuenteOpciones(columna.optionSource)]?.find(
        item => String(item.valor) === String(valor)
      );
      if (opcion) {
        return opcion.etiqueta;
      }
    }

    if (columna.type === 'checkbox') {
      return valor ? 'Si' : 'No';
    }

    if (columna.type === 'status') {
      return valor ? 'Activo' : 'Inactivo';
    }

    if (columna.type === 'time') {
      return String(valor).slice(0, 5);
    }

    if (columna.type === 'datetime') {
      return new Date(String(valor)).toLocaleString();
    }

    return String(valor);
  }

  esRegistroSistema(registro: Registro | null): boolean {
    const protection = this.proteccionActual();
    if (!protection || !registro) {
      return false;
    }

    const id = registro[protection.systemIdKey];
    return protection.systemIds.some(systemId => String(systemId) === String(id));
  }

  campoBloqueado(campo: CampoMantenedor): boolean {
    const protection = this.proteccionActual();
    return Boolean(
      protection &&
      this.registroSistemaEditando() &&
      protection.lockedFieldsOnSystemEdit.includes(campo.key)
    );
  }

  eliminacionBloqueada(registro: Registro): boolean {
    const protection = this.proteccionActual();
    return Boolean(protection?.disableDeleteForSystem && this.esRegistroSistema(registro));
  }

  puedeSeleccionar(registro: Registro): boolean {
    return !this.eliminacionBloqueada(registro);
  }

  obtenerRegistroId(registro: Registro): unknown {
    const config = this.config();
    return config ? this.obtenerRegistroIdPath(config, registro) : registro;
  }

  private obtenerRegistroIdPath(config: MantenedorConfig, registro: Registro): string | number {
    if (Array.isArray(config.idKey)) {
      return config.idKey
        .map(key => encodeURIComponent(String(registro[key] ?? '')))
        .join('/');
    }

    return registro[config.idKey] as string | number;
  }

  private cargarRegistros(): void {
    const config = this.config();
    if (!config) {
      return;
    }

    this.cargando.set(true);
    this.errores.set([]);

    this.service.obtener(config.endpoint, this.construirFiltros(config)).subscribe({
      next: resultado => {
        this.registros.set(resultado.items);
        this.totalCount.set(resultado.totalCount);
        this.totalPages.set(resultado.totalPages);
        this.limpiarSeleccion();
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

  private ejecutarEliminacion(config: MantenedorConfig, registro: Registro): void {
    this.cargando.set(true);
    this.errores.set([]);

    this.service.eliminar(config.endpoint, this.obtenerRegistroIdPath(config, registro)).subscribe({
      next: () => this.cargarRegistros(),
      error: error => {
        this.cargando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  private ejecutarEliminacionMasiva(config: MantenedorConfig, registros: Registro[]): void {
    this.cargando.set(true);
    this.errores.set([]);

    forkJoin(registros.map(registro =>
      this.service.eliminar(config.endpoint, this.obtenerRegistroIdPath(config, registro))
    )).subscribe({
      next: () => {
        this.limpiarSeleccion();
        this.cargarRegistros();
      },
      error: error => {
        this.cargando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  private registrosSeleccionados(): Registro[] {
    const seleccion = this.seleccionados();
    return this.registros().filter(registro =>
      this.puedeSeleccionar(registro) && seleccion.has(this.claveSeleccion(registro))
    );
  }

  private registrosSeleccionables(): Registro[] {
    return this.registros().filter(registro => this.puedeSeleccionar(registro));
  }

  private claveSeleccion(registro: Registro): string {
    const config = this.config();
    return config ? String(this.obtenerRegistroIdPath(config, registro)) : JSON.stringify(registro);
  }

  private cargarOpciones(config: MantenedorConfig): void {
    this.opciones.set({});
    this.cargarOpcionesColumnas(config);
    this.cargarOpcionesCampos(config.filters, this.filtrosForm, 'filters');
    this.cargarOpcionesCampos(config.fields, this.form, 'form');
  }

  private cargarOpcionesColumnas(config: MantenedorConfig): void {
    const sources = new Set(config.columns.map(columna => columna.optionSource).filter(Boolean) as string[]);

    sources.forEach(source => {
      this.service.obtenerOpciones(source).subscribe({
        next: opciones => this.actualizarOpciones(this.claveFuenteOpciones(source), opciones),
        error: error => this.errores.set(extraerErrores(error))
      });
    });
  }

  private cargarOpcionesCampos(
    campos: Array<CampoMantenedor | FiltroMantenedor>,
    grupo: FormGroup,
    ambito: Exclude<AmbitoOpciones, 'columns'>
  ): void {
    campos
      .filter(campo => campo.optionSource && !campo.options)
      .forEach(campo => this.cargarOpcionesCampo(campo, grupo, ambito));
  }

  private cargarOpcionesCampo(
    campo: CampoMantenedor | FiltroMantenedor,
    grupo: FormGroup,
    ambito: Exclude<AmbitoOpciones, 'columns'>
  ): void {
    if (!campo.optionSource) {
      return;
    }

    const dependencias = this.dependenciasPresentes(campo, grupo);
    const tieneDependenciaPendiente = dependencias.some(dependencia =>
      !this.valorConContenido(grupo.get(dependencia)?.value)
    );

    if (tieneDependenciaPendiente) {
      this.actualizarOpciones(this.claveOpciones(campo, ambito), []);
      return;
    }

    this.service.obtenerOpciones(campo.optionSource, this.contextoOpciones(dependencias, grupo)).subscribe({
      next: opciones => this.actualizarOpciones(this.claveOpciones(campo, ambito), opciones),
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private registrarRecargaOpcionesDependientes(
    campos: Array<CampoMantenedor | FiltroMantenedor>,
    grupo: FormGroup,
    ambito: Exclude<AmbitoOpciones, 'columns'>
  ): void {
    const subscription = ambito === 'filters'
      ? this.filtrosOpcionesSubscription
      : this.formularioOpcionesSubscription;

    campos
      .filter(campo => campo.optionSource && !campo.options)
      .forEach(campo => {
        this.dependenciasPresentes(campo, grupo).forEach(dependencia => {
          const dependenciaControl = grupo.get(dependencia);
          if (!dependenciaControl) {
            return;
          }

          subscription.add(dependenciaControl.valueChanges.subscribe(() => {
            const controlDependiente = grupo.get(campo.key);
            if (controlDependiente?.value !== '') {
              controlDependiente?.setValue('', { emitEvent: false });
            }
            this.cargarOpcionesCampo(campo, grupo, ambito);
          }));
        });
      });
  }

  private dependenciasPresentes(campo: CampoMantenedor | FiltroMantenedor, grupo: FormGroup): string[] {
    if (!campo.optionSource) {
      return [];
    }

    return this.service
      .obtenerDependenciasOpciones(campo.optionSource)
      .filter(dependencia => grupo.contains(dependencia));
  }

  private contextoOpciones(dependencias: string[], grupo: FormGroup): Registro {
    return dependencias.reduce<Registro>((acc, dependencia) => {
      acc[dependencia] = grupo.get(dependencia)?.value;
      return acc;
    }, {});
  }

  private actualizarOpciones(key: string, opciones: OpcionMantenedor[]): void {
    this.opciones.update(actuales => ({
      ...actuales,
      [key]: opciones
    }));
  }

  private claveOpciones(campo: CampoMantenedor | FiltroMantenedor, ambito: AmbitoOpciones): string {
    if (!campo.optionSource || ambito === 'columns') {
      return campo.optionSource ? this.claveFuenteOpciones(campo.optionSource) : '';
    }

    return `${ambito}:${campo.key}:${campo.optionSource}`;
  }

  private claveFuenteOpciones(source: string): string {
    return `source:${source}`;
  }

  private primeraDependenciaFaltante(campo: CampoMantenedor | FiltroMantenedor, ambito: AmbitoOpciones): string | null {
    if (ambito === 'columns' || !campo.optionSource) {
      return null;
    }

    const grupo = ambito === 'filters' ? this.filtrosForm : this.form;
    return this.dependenciasPresentes(campo, grupo).find(dependencia =>
      !this.valorConContenido(grupo.get(dependencia)?.value)
    ) ?? null;
  }

  private etiquetaCampoDependencia(key: string): string {
    const config = this.config();
    const campo = [...(config?.fields ?? []), ...(config?.filters ?? [])].find(item => item.key === key);
    return campo?.label ?? key;
  }

  private valorConContenido(value: unknown): boolean {
    return value !== null && value !== undefined && value !== '';
  }

  private crearFormularioFiltros(config: MantenedorConfig): void {
    this.filtrosOpcionesSubscription.unsubscribe();
    this.filtrosOpcionesSubscription = new Subscription();

    const group: Record<string, FormControl> = {};

    config.filters.forEach(filtro => {
      group[filtro.key] = new FormControl<string | boolean | number | null>('');
    });

    this.filtrosForm = this.fb.group(group);
    this.aplicarSedePredeterminada(this.filtrosForm);
    this.registrarRecargaOpcionesDependientes(config.filters, this.filtrosForm, 'filters');
    this.cargarOpcionesCampos(config.filters, this.filtrosForm, 'filters');
  }

  private extraerQueryParams(config: MantenedorConfig, queryParams: ParamMap): Registro {
    const keys = new Set([
      ...config.filters.map(filtro => filtro.key),
      ...config.fields.map(campo => campo.key)
    ]);
    const valores: Registro = {};

    keys.forEach(key => {
      const value = queryParams.get(key);
      if (value !== null && value !== '') {
        valores[key] = value;
      }
    });

    return valores;
  }

  private aplicarQueryParamsAFiltros(config: MantenedorConfig): void {
    const valores = config.filters.reduce<Registro>((acc, filtro) => {
      if (this.queryParamsActuales[filtro.key] !== undefined && this.filtrosForm.contains(filtro.key)) {
        acc[filtro.key] = this.queryParamsActuales[filtro.key];
      }

      return acc;
    }, {});

    this.filtrosForm.patchValue(valores);
  }

  private aplicarQueryParamsAFormulario(config: MantenedorConfig): void {
    const valores = config.fields.reduce<Registro>((acc, campo) => {
      if (this.queryParamsActuales[campo.key] !== undefined && this.form.contains(campo.key)) {
        acc[campo.key] = this.queryParamsActuales[campo.key];
      }

      return acc;
    }, {});

    this.form.patchValue(valores);
  }

  private crearFormularioRegistro(config: MantenedorConfig, registro?: Registro): void {
    this.formularioOpcionesSubscription.unsubscribe();
    this.formularioOpcionesSubscription = new Subscription();

    const group: Record<string, FormControl> = {};

    config.fields.forEach(campo => {
      const validators: ValidatorFn[] = [];
      if (campo.required || (campo.requiredOnCreate && !registro)) {
        validators.push(Validators.required);
      }
      if (campo.maxLength) {
        validators.push(Validators.maxLength(campo.maxLength));
      }
      if (campo.minLength) {
        validators.push(Validators.minLength(campo.minLength));
      }
      if (campo.min !== undefined) {
        validators.push(Validators.min(campo.min));
      }

      group[campo.key] = new FormControl(this.valorInicialCampo(campo, registro), validators);
    });

    this.form = this.fb.group(group);
    this.aplicarProteccionFormulario(config, registro);
    this.aplicarSedePredeterminada(this.form);
    this.registrarRecargaOpcionesDependientes(config.fields, this.form, 'form');
    this.cargarOpcionesCampos(config.fields, this.form, 'form');
  }

  private aplicarSedePredeterminada(grupo: FormGroup): void {
    if (!grupo.contains('branchId') || !this.seguridadService.debePreseleccionarSede()) {
      return;
    }

    const control = grupo.get('branchId');
    if (!control || this.valorConContenido(control.value)) {
      return;
    }

    control.setValue(this.seguridadService.valorSedePredeterminada(), { emitEvent: false });
  }

  private aplicarProteccionFormulario(config: MantenedorConfig, registro?: Registro): void {
    if (!registro || !config.protection || !this.esRegistroProtegido(config.protection, registro)) {
      return;
    }

    config.protection.lockedFieldsOnSystemEdit.forEach(key => {
      this.form.get(key)?.disable({ emitEvent: false });
    });
  }

  private esRegistroProtegido(protection: ProteccionMantenedor, registro: Registro): boolean {
    const id = registro[protection.systemIdKey];
    return protection.systemIds.some(systemId => String(systemId) === String(id));
  }

  private valorInicialCampo(campo: CampoMantenedor, registro?: Registro): unknown {
    if (!registro) {
      if (campo.defaultValue !== undefined) {
        return campo.defaultValue;
      }

      return campo.type === 'checkbox' ? false : '';
    }

    const valor = registro[campo.key];
    if (campo.type === 'time' && typeof valor === 'string') {
      return valor.slice(0, 5);
    }

    if (campo.type === 'checkbox') {
      return Boolean(valor);
    }

    return valor ?? '';
  }

  private construirFiltros(config: MantenedorConfig): Registro {
    const raw = this.filtrosForm.getRawValue() as Registro;
    const filtros: Registro = {
      page: this.pagina(),
      pageSize: this.pageSize()
    };

    config.filters.forEach(filtro => {
      const value = raw[filtro.key];
      filtros[filtro.key] = this.normalizarValor(filtro, value, 'filters');
    });

    return filtros;
  }

  private construirPayload(config: MantenedorConfig): Registro {
    const raw = this.form.getRawValue() as Registro;
    const payload: Registro = {};

    config.fields.forEach(campo => {
      payload[campo.key] = this.normalizarValor(campo, raw[campo.key], 'form');
    });

    if (config.tipo === 'feriados' && payload['isClosed']) {
      payload['openTime'] = null;
      payload['closeTime'] = null;
    }

    return payload;
  }

  private normalizarValor(
    campo: CampoMantenedor | FiltroMantenedor,
    value: unknown,
    ambito: Exclude<AmbitoOpciones, 'columns'>
  ): unknown {
    if (value === '') {
      return this.esRequerido(campo) ? value : null;
    }

    if (campo.type === 'number') {
      return value === null || value === undefined ? null : Number(value);
    }

    if (campo.type === 'select') {
      if (value === null || value === undefined || value === '') {
        return null;
      }

      const opciones = this.opcionesCampo(campo, ambito);
      const opcion = opciones.find(item => String(item.valor) === String(value));
      const valor = opcion?.valor ?? value;

      if (typeof valor === 'boolean') {
        return valor;
      }

      if (typeof valor === 'number') {
        return valor;
      }

      return String(valor);
    }

    if (campo.type === 'checkbox') {
      return Boolean(value);
    }

    if (campo.type === 'time' && typeof value === 'string' && value.length === 5) {
      return `${value}:00`;
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' && !this.esRequerido(campo) ? null : trimmed;
    }

    return value;
  }

  private esRequerido(campo: CampoMantenedor | FiltroMantenedor): boolean {
    return 'required' in campo && Boolean(campo.required);
  }

  private crearCsvRegistros(config: MantenedorConfig, registros: Registro[]): string {
    const encabezados = config.columns.map(columna => columna.label);
    const filas = registros.map(registro =>
      config.columns.map(columna => this.valorColumna(registro, columna))
    );

    return [
      encabezados.map(valor => this.escaparCsv(valor)).join(';'),
      ...filas.map(fila => fila.map(valor => this.escaparCsv(valor)).join(';'))
    ].join('\r\n');
  }

  private escaparCsv(valor: unknown): string {
    const texto = String(valor ?? '').replace(/"/g, '""');
    return `"${texto}"`;
  }

  private descargarBlob(blob: Blob, nombre: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nombre;
    link.click();
    URL.revokeObjectURL(url);
  }

  private fechaActual(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
