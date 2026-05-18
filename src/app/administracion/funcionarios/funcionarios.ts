import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin, Observable, Subscription } from 'rxjs';
import {
  ModalMensaje,
  ModalMensajeTipo
} from '../../compartidos/componentes/modal-mensaje/modal-mensaje';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { SelectBuscador, SelectBuscadorOption } from '../../compartidos/componentes/select-buscador/select-buscador';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { SeguridadService } from '../../seguridad/seguridad.service';
import {
  ActualizarFuncionarioRequest,
  FuncionarioDTO,
  SelectOptionDTO,
  StaffBranchDTO,
  StaffQueueDTO
} from '../funcionarios';
import { FuncionariosService } from '../funcionarios.service';

interface ModalFuncionarios {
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
  selector: 'app-funcionarios',
  imports: [DatePipe, ReactiveFormsModule, MostrarErrores, ModalMensaje, SelectBuscador],
  templateUrl: './funcionarios.html',
  styleUrl: './funcionarios.css'
})
export class Funcionarios implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private funcionariosService = inject(FuncionariosService);
  private seguridadService = inject(SeguridadService);
  private subscription = new Subscription();

  funcionarios = signal<FuncionarioDTO[]>([]);
  sucursales = signal<SelectOptionDTO[]>([]);
  usuariosIdentidad = signal<SelectOptionDTO[]>([]);
  filasDisponibles = signal<SelectOptionDTO[]>([]);
  sedesFuncionario = signal<StaffBranchDTO[]>([]);
  filasFuncionario = signal<StaffQueueDTO[]>([]);
  staffSeleccionado = signal<FuncionarioDTO | null>(null);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargando = signal(false);
  cargandoFicha = signal(false);
  guardandoDatos = signal(false);
  guardandoSede = signal(false);
  guardandoFila = signal(false);
  cargandoOpciones = signal(false);
  buscandoSucursales = signal(false);
  buscandoFilas = signal(false);
  modalAbierto = signal(false);
  modalConfirmacion = signal<ModalFuncionarios | null>(null);
  seleccionados = signal<Set<number>>(new Set());
  pagina = signal(1);
  totalCount = signal(0);
  totalPages = signal(0);
  readonly pageSize = 20;

  sedesActivas = computed(() => this.sedesFuncionario().filter(sede => sede.isActive));
  filasActivas = computed(() => this.filasFuncionario().filter(fila => fila.isActive));
  sedesActivasOpciones = computed<SelectBuscadorOption[]>(() =>
    this.sedesActivas().map(sede => ({
      value: sede.branchId,
      label: this.detalleSede(sede),
      branchId: sede.branchId,
      isActive: sede.isActive
    })));
  fichaGuardada = computed(() => Boolean(this.staffSeleccionado()?.staffId));
  puedeAsignarFilas = computed(() => this.sedesActivas().length > 0);
  totalSeleccionados = computed(() => this.seleccionados().size);
  funcionariosSeleccionablesPagina = computed(() =>
    this.funcionarios().filter(funcionario => this.puedeSeleccionarFuncionario(funcionario)));
  todosPaginaSeleccionados = computed(() => {
    const seleccionables = this.funcionariosSeleccionablesPagina();
    return seleccionables.length > 0 &&
      seleccionables.every(funcionario => this.seleccionados().has(this.claveSeleccion(funcionario)));
  });

  filtrosForm = this.fb.group({
    branchId: [''],
    search: [''],
    isActive: ['true']
  });

  staffForm = this.crearStaffForm();

  sedeForm = this.fb.group({
    branchId: ['', [Validators.required]],
    isDefault: [false],
    isActive: [true]
  });

  filaForm = this.fb.group({
    branchId: ['', [Validators.required]],
    queueId: ['', [Validators.required]],
    canCall: [true],
    isActive: [true]
  });

  ngOnInit(): void {
    this.subscription.add(
      this.filaForm.controls.branchId.valueChanges.subscribe(value => {
        this.filaForm.controls.queueId.setValue('');
        this.cargarFilasDisponibles(this.normalizarNumero(value));
      })
    );

    this.cargarOpciones();
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }

  buscar(): void {
    this.pagina.set(1);
    this.cargarFuncionarios();
  }

  limpiar(): void {
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.filtrosForm.reset({
      branchId,
      search: '',
      isActive: 'true'
    });
    this.buscar();
  }

  alternarSeleccion(funcionario: FuncionarioDTO, seleccionado: boolean): void {
    if (!this.puedeSeleccionarFuncionario(funcionario)) {
      return;
    }

    const clave = this.claveSeleccion(funcionario);
    this.seleccionados.update(actual => {
      const siguiente = new Set(actual);
      seleccionado ? siguiente.add(clave) : siguiente.delete(clave);
      return siguiente;
    });
  }

  alternarSeleccionPagina(seleccionado: boolean): void {
    this.seleccionados.update(actual => {
      const siguiente = new Set(actual);
      this.funcionariosSeleccionablesPagina().forEach(funcionario => {
        const clave = this.claveSeleccion(funcionario);
        seleccionado ? siguiente.add(clave) : siguiente.delete(clave);
      });
      return siguiente;
    });
  }

  estaSeleccionado(funcionario: FuncionarioDTO): boolean {
    return this.seleccionados().has(this.claveSeleccion(funcionario));
  }

  limpiarSeleccion(): void {
    this.seleccionados.set(new Set());
  }

  puedeSeleccionarFuncionario(funcionario: FuncionarioDTO): boolean {
    return funcionario.isActive;
  }

  exportarSeleccionCsv(): void {
    const funcionarios = this.funcionariosSeleccionados();
    if (funcionarios.length === 0) {
      return;
    }

    const blob = new Blob([this.crearCsvFuncionarios(funcionarios)], { type: 'text/csv;charset=utf-8' });
    this.descargarBlob(blob, `funcionarios-${this.fechaActual()}.csv`);
    this.mensaje.set(`${funcionarios.length} funcionarios exportados.`);
  }

  desactivarSeleccionados(): void {
    const funcionarios = this.funcionariosSeleccionados()
      .filter(funcionario => this.puedeSeleccionarFuncionario(funcionario));
    if (funcionarios.length === 0) {
      return;
    }

    this.modalConfirmacion.set({
      tipo: 'danger',
      titulo: 'Desactivar funcionarios seleccionados',
      mensaje: `${funcionarios.length} funcionarios dejaran de poder operar filas y ventanillas.`,
      detalles: [
        'Las asignaciones quedan conservadas para reactivacion posterior.',
        ...funcionarios.slice(0, 5).map(funcionario => funcionario.displayName),
        ...(funcionarios.length > 5 ? [`Y ${funcionarios.length - 5} funcionarios mas.`] : [])
      ],
      textoConfirmar: 'Desactivar seleccion',
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarDesactivacionMasiva(funcionarios)
    });
  }

  paginaAnterior(): void {
    if (this.pagina() <= 1) {
      return;
    }

    this.pagina.update(valor => valor - 1);
    this.cargarFuncionarios();
  }

  paginaSiguiente(): void {
    if (this.pagina() >= this.totalPages()) {
      return;
    }

    this.pagina.update(valor => valor + 1);
    this.cargarFuncionarios();
  }

  abrirNuevo(): void {
    this.staffSeleccionado.set(null);
    this.sedesFuncionario.set([]);
    this.filasFuncionario.set([]);
    this.filasDisponibles.set([]);
    this.staffForm = this.crearStaffForm();
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.sedeForm.reset({ branchId, isDefault: false, isActive: true });
    this.filaForm.reset({ branchId, queueId: '', canCall: true, isActive: true });
    this.errores.set([]);
    this.mensaje.set(null);
    this.modalAbierto.set(true);
  }

  abrirFicha(funcionario: FuncionarioDTO): void {
    this.cargandoFicha.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    forkJoin({
      funcionario: this.funcionariosService.obtenerPorId(funcionario.staffId),
      sedes: this.funcionariosService.obtenerSedesFuncionario(funcionario.staffId),
      filas: this.funcionariosService.obtenerFilasFuncionario(funcionario.staffId)
    }).subscribe({
      next: resultado => {
        this.staffSeleccionado.set(resultado.funcionario);
        this.staffForm = this.crearStaffForm(resultado.funcionario);
        this.sedesFuncionario.set(resultado.sedes.items);
        this.filasFuncionario.set(resultado.filas.items);
        this.prepararFormulariosAsignacion();
        this.modalAbierto.set(true);
        this.cargandoFicha.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoFicha.set(false);
      }
    });
  }

  cerrarFicha(): void {
    if (this.guardandoDatos() || this.guardandoSede() || this.guardandoFila()) {
      return;
    }

    this.modalAbierto.set(false);
    this.staffSeleccionado.set(null);
  }

  guardarDatos(): void {
    if (this.staffForm.invalid || this.guardandoDatos()) {
      this.staffForm.markAllAsTouched();
      return;
    }

    const funcionario = this.staffSeleccionado();
    const request = this.crearPayloadFuncionario();
    const peticion = funcionario
      ? this.funcionariosService.actualizar(funcionario.staffId, request)
      : this.funcionariosService.crear(request);

    this.guardandoDatos.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    peticion.subscribe({
      next: respuesta => {
        this.staffSeleccionado.set(respuesta);
        this.staffForm = this.crearStaffForm(respuesta);
        this.guardandoDatos.set(false);
        this.mensaje.set(funcionario ? 'Funcionario actualizado.' : 'Funcionario creado. Ahora puedes asignar sedes y filas.');
        this.cargarFuncionarios();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoDatos.set(false);
      }
    });
  }

  guardarSede(): void {
    const funcionario = this.staffSeleccionado();
    if (!funcionario || this.sedeForm.invalid || this.guardandoSede()) {
      this.sedeForm.markAllAsTouched();
      return;
    }

    const branchId = this.normalizarNumero(this.sedeForm.controls.branchId.value) ?? 0;
    const request = {
      isDefault: this.sedeForm.controls.isDefault.value === true,
      isActive: this.sedeForm.controls.isActive.value === true
    };
    const existente = this.sedesFuncionario().find(sede => sede.branchId === branchId);
    const peticion = existente
      ? this.funcionariosService.actualizarSede(funcionario.staffId, branchId, request)
      : this.funcionariosService.crearSede({
        staffId: funcionario.staffId,
        branchId,
        ...request
      });

    this.guardandoSede.set(true);
    this.errores.set([]);

    peticion.subscribe({
      next: () => {
        this.guardandoSede.set(false);
        this.mensaje.set(existente ? 'Sede actualizada.' : 'Sede asignada.');
        this.recargarAsignaciones(funcionario.staffId);
        this.sedeForm.reset({
          branchId: this.seguridadService.valorSedePredeterminada(),
          isDefault: false,
          isActive: true
        });
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoSede.set(false);
      }
    });
  }

  editarSede(sede: StaffBranchDTO): void {
    this.sedeForm.reset({
      branchId: String(sede.branchId),
      isDefault: sede.isDefault,
      isActive: sede.isActive
    });
  }

  alternarSede(sede: StaffBranchDTO): void {
    const funcionario = this.staffSeleccionado();
    if (!funcionario || this.guardandoSede()) {
      return;
    }

    this.guardandoSede.set(true);
    this.errores.set([]);

    const peticion: Observable<unknown> = sede.isActive
      ? this.funcionariosService.desactivarSede(funcionario.staffId, sede.branchId)
      : this.funcionariosService.actualizarSede(funcionario.staffId, sede.branchId, {
        isDefault: sede.isDefault,
        isActive: true
      });

    peticion.subscribe({
      next: () => {
        this.guardandoSede.set(false);
        this.mensaje.set(sede.isActive ? 'Sede desactivada.' : 'Sede activada.');
        this.recargarAsignaciones(funcionario.staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoSede.set(false);
      }
    });
  }

  marcarSedePrincipal(sede: StaffBranchDTO): void {
    const funcionario = this.staffSeleccionado();
    if (!funcionario || sede.isDefault || this.guardandoSede()) {
      return;
    }

    this.guardandoSede.set(true);
    this.errores.set([]);

    this.funcionariosService.actualizarSede(funcionario.staffId, sede.branchId, {
      isDefault: true,
      isActive: true
    }).subscribe({
      next: () => {
        this.guardandoSede.set(false);
        this.mensaje.set('Sede principal actualizada.');
        this.recargarAsignaciones(funcionario.staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoSede.set(false);
      }
    });
  }

  guardarFila(): void {
    const funcionario = this.staffSeleccionado();
    if (!funcionario || this.filaForm.invalid || this.guardandoFila()) {
      this.filaForm.markAllAsTouched();
      return;
    }

    const branchId = this.normalizarNumero(this.filaForm.controls.branchId.value) ?? 0;
    const queueId = this.normalizarNumero(this.filaForm.controls.queueId.value) ?? 0;
    const sedeActiva = this.sedesActivas().some(sede => sede.branchId === branchId);
    if (!sedeActiva) {
      this.errores.set(['El funcionario debe tener la sede activa antes de asignar filas.']);
      return;
    }

    const request = {
      canCall: this.filaForm.controls.canCall.value === true,
      isActive: this.filaForm.controls.isActive.value === true
    };
    const existente = this.filasFuncionario().find(fila =>
      fila.branchId === branchId && fila.queueId === queueId
    );
    const peticion = existente
      ? this.funcionariosService.actualizarFila(funcionario.staffId, branchId, queueId, request)
      : this.funcionariosService.crearFila({
        staffId: funcionario.staffId,
        branchId,
        queueId,
        ...request
      });

    this.guardandoFila.set(true);
    this.errores.set([]);

    peticion.subscribe({
      next: () => {
        this.guardandoFila.set(false);
        this.mensaje.set(existente ? 'Fila actualizada.' : 'Fila asignada.');
        this.recargarAsignaciones(funcionario.staffId);
        this.filaForm.reset({
          branchId: this.seguridadService.valorSedePredeterminada(),
          queueId: '',
          canCall: true,
          isActive: true
        });
        this.filasDisponibles.set([]);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoFila.set(false);
      }
    });
  }

  editarFila(fila: StaffQueueDTO): void {
    this.filaForm.patchValue({
      branchId: String(fila.branchId),
      queueId: String(fila.queueId),
      canCall: fila.canCall,
      isActive: fila.isActive
    }, { emitEvent: false });
    this.cargarFilasDisponibles(fila.branchId);
  }

  alternarFila(fila: StaffQueueDTO): void {
    const funcionario = this.staffSeleccionado();
    if (!funcionario || this.guardandoFila()) {
      return;
    }

    this.guardandoFila.set(true);
    this.errores.set([]);

    const peticion: Observable<unknown> = fila.isActive
      ? this.funcionariosService.desactivarFila(funcionario.staffId, fila.branchId, fila.queueId)
      : this.funcionariosService.actualizarFila(funcionario.staffId, fila.branchId, fila.queueId, {
        canCall: fila.canCall,
        isActive: true
      });

    peticion.subscribe({
      next: () => {
        this.guardandoFila.set(false);
        this.mensaje.set(fila.isActive ? 'Fila desactivada.' : 'Fila activada.');
        this.recargarAsignaciones(funcionario.staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoFila.set(false);
      }
    });
  }

  alternarPermisoLlamado(fila: StaffQueueDTO): void {
    const funcionario = this.staffSeleccionado();
    if (!funcionario || this.guardandoFila()) {
      return;
    }

    this.guardandoFila.set(true);
    this.errores.set([]);

    this.funcionariosService.actualizarFila(funcionario.staffId, fila.branchId, fila.queueId, {
      canCall: !fila.canCall,
      isActive: fila.isActive
    }).subscribe({
      next: () => {
        this.guardandoFila.set(false);
        this.mensaje.set('Permiso de llamado actualizado.');
        this.recargarAsignaciones(funcionario.staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoFila.set(false);
      }
    });
  }

  desactivar(funcionario: FuncionarioDTO): void {
    if (!this.puedeSeleccionarFuncionario(funcionario)) {
      return;
    }

    this.modalConfirmacion.set({
      tipo: 'danger',
      titulo: 'Desactivar funcionario',
      mensaje: `${funcionario.displayName} dejara de poder operar filas y ventanillas.`,
      detalles: ['Las asignaciones quedan conservadas para reactivacion posterior.'],
      textoConfirmar: 'Desactivar',
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarDesactivacion(funcionario)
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

  buscarSucursalesSelect(search: string): void {
    this.buscandoSucursales.set(true);
    this.funcionariosService.obtenerSucursales(this.normalizarTexto(search)).subscribe({
      next: sucursales => {
        this.sucursales.set(this.mezclarOpciones(this.sucursales(), sucursales));
        this.buscandoSucursales.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.buscandoSucursales.set(false);
      }
    });
  }

  buscarFilasSelect(search: string): void {
    this.cargarFilasDisponibles(
      this.normalizarNumero(this.filaForm.controls.branchId.value),
      this.normalizarTexto(search)
    );
  }

  control(nombre: string): FormControl {
    return this.staffForm.get(nombre) as FormControl;
  }

  controlSede(nombre: string): FormControl {
    return this.sedeForm.get(nombre) as FormControl;
  }

  controlFila(nombre: string): FormControl {
    return this.filaForm.get(nombre) as FormControl;
  }

  nombreSede(branchId: number): string {
    return this.sucursales().find(sede => Number(sede.value) === branchId)?.label ?? 'Sede asignada';
  }

  detalleSede(sede: StaffBranchDTO): string {
    const etiqueta = this.nombreSede(sede.branchId);
    return etiqueta !== sede.branchName ? etiqueta : 'Sede habilitada para atencion';
  }

  usuarioVinculado(funcionario: FuncionarioDTO | null): string {
    if (!funcionario?.identityUserId) {
      return 'Sin usuario vinculado';
    }

    return this.usuariosIdentidad().find(usuario => usuario.value === funcionario.identityUserId)?.label
      ?? funcionario.identityUserId;
  }

  usuarioEnOpciones(funcionario: FuncionarioDTO | null): boolean {
    if (!funcionario?.identityUserId) {
      return true;
    }

    return this.usuariosIdentidad().some(usuario => usuario.value === funcionario.identityUserId);
  }

  trackFuncionario(_: number, funcionario: FuncionarioDTO): number {
    return funcionario.staffId;
  }

  trackSede(_: number, sede: StaffBranchDTO): string {
    return `${sede.staffId}-${sede.branchId}`;
  }

  trackFila(_: number, fila: StaffQueueDTO): string {
    return `${fila.staffId}-${fila.branchId}-${fila.queueId}`;
  }

  private cargarOpciones(): void {
    this.cargandoOpciones.set(true);

    forkJoin({
      sucursales: this.funcionariosService.obtenerSucursales(),
      usuarios: this.funcionariosService.obtenerUsuariosIdentidad()
    }).subscribe({
      next: resultado => {
        this.sucursales.set(resultado.sucursales);
        this.usuariosIdentidad.set(resultado.usuarios);
        this.aplicarSedePredeterminada();
        this.cargandoOpciones.set(false);
        this.cargarFuncionarios();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  private cargarFuncionarios(): void {
    this.cargando.set(true);
    this.errores.set([]);

    this.funcionariosService.obtener({
      page: this.pagina(),
      pageSize: this.pageSize,
      branchId: this.normalizarNumero(this.filtrosForm.controls.branchId.value),
      search: this.normalizarTexto(this.filtrosForm.controls.search.value),
      isActive: this.normalizarBooleano(this.filtrosForm.controls.isActive.value)
    }).subscribe({
      next: resultado => {
        this.funcionarios.set(resultado.items);
        this.totalCount.set(resultado.totalCount);
        this.totalPages.set(resultado.totalPages);
        this.limpiarSeleccion();
        this.cargando.set(false);
      },
      error: error => {
        this.funcionarios.set([]);
        this.totalCount.set(0);
        this.totalPages.set(0);
        this.limpiarSeleccion();
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private recargarAsignaciones(staffId: number): void {
    forkJoin({
      sedes: this.funcionariosService.obtenerSedesFuncionario(staffId),
      filas: this.funcionariosService.obtenerFilasFuncionario(staffId)
    }).subscribe({
      next: resultado => {
        this.sedesFuncionario.set(resultado.sedes.items);
        this.filasFuncionario.set(resultado.filas.items);
      },
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private prepararFormulariosAsignacion(): void {
    const sedePredeterminada = this.seguridadService.sedePredeterminadaId();
    this.sedeForm.reset({
      branchId: sedePredeterminada ? String(sedePredeterminada) : '',
      isDefault: false,
      isActive: true
    });
    const primeraSede = this.sedesActivas()[0]?.branchId ?? sedePredeterminada;
    this.filaForm.reset({
      branchId: primeraSede ? String(primeraSede) : '',
      queueId: '',
      canCall: true,
      isActive: true
    }, { emitEvent: false });
    this.cargarFilasDisponibles(primeraSede ?? null);
  }

  private aplicarSedePredeterminada(): void {
    if (!this.seguridadService.debePreseleccionarSede() || this.filtrosForm.controls.branchId.value) {
      return;
    }

    this.filtrosForm.patchValue({
      branchId: this.seguridadService.valorSedePredeterminada()
    }, { emitEvent: false });
  }

  private cargarFilasDisponibles(branchId: number | null, search: string | null = null): void {
    if (!branchId) {
      this.filasDisponibles.set([]);
      return;
    }

    this.buscandoFilas.set(true);
    this.funcionariosService.obtenerFilas(branchId, search).subscribe({
      next: filas => {
        this.filasDisponibles.set(search ? this.mezclarOpciones(this.filasDisponibles(), filas) : filas);
        this.buscandoFilas.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.buscandoFilas.set(false);
      }
    });
  }

  private ejecutarDesactivacion(funcionario: FuncionarioDTO): void {
    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.funcionariosService.desactivar(funcionario.staffId).subscribe({
      next: () => {
        this.mensaje.set('Funcionario desactivado.');
        if (this.staffSeleccionado()?.staffId === funcionario.staffId) {
          this.cerrarFicha();
        }
        this.cargarFuncionarios();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private ejecutarDesactivacionMasiva(funcionarios: FuncionarioDTO[]): void {
    if (funcionarios.length === 0) {
      return;
    }

    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    forkJoin(funcionarios.map(funcionario => this.funcionariosService.desactivar(funcionario.staffId))).subscribe({
      next: () => {
        this.limpiarSeleccion();
        this.mensaje.set(`${funcionarios.length} funcionarios desactivados.`);
        this.cargarFuncionarios();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private crearStaffForm(funcionario?: FuncionarioDTO) {
    return this.fb.group({
      identityUserId: [funcionario?.identityUserId ?? ''],
      code: [funcionario?.code ?? '', [Validators.maxLength(30)]],
      displayName: [funcionario?.displayName ?? '', [Validators.required, Validators.maxLength(150)]],
      email: [funcionario?.email ?? '', [Validators.email, Validators.maxLength(200)]],
      isActive: [funcionario?.isActive ?? true]
    });
  }

  private crearPayloadFuncionario(): ActualizarFuncionarioRequest {
    return {
      identityUserId: this.normalizarTexto(this.staffForm.controls.identityUserId.value),
      code: this.normalizarTexto(this.staffForm.controls.code.value),
      displayName: this.normalizarTexto(this.staffForm.controls.displayName.value) ?? '',
      email: this.normalizarTexto(this.staffForm.controls.email.value),
      isActive: this.staffForm.controls.isActive.value === true
    };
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

  private normalizarBooleano(valor: unknown): boolean | null {
    if (valor === true || valor === 'true') {
      return true;
    }

    if (valor === false || valor === 'false') {
      return false;
    }

    return null;
  }

  private mezclarOpciones(actuales: SelectOptionDTO[], nuevas: SelectOptionDTO[]): SelectOptionDTO[] {
    const map = new Map<string, SelectOptionDTO>();
    [...actuales, ...nuevas].forEach(opcion => map.set(String(opcion.value), opcion));
    return Array.from(map.values()).sort((left, right) => left.label.localeCompare(right.label));
  }

  private funcionariosSeleccionados(): FuncionarioDTO[] {
    const seleccion = this.seleccionados();
    return this.funcionarios().filter(funcionario => seleccion.has(this.claveSeleccion(funcionario)));
  }

  private claveSeleccion(funcionario: FuncionarioDTO): number {
    return funcionario.staffId;
  }

  private crearCsvFuncionarios(funcionarios: FuncionarioDTO[]): string {
    const encabezados = [
      'Funcionario',
      'Correo',
      'Codigo',
      'Usuario vinculado',
      'Estado',
      'Creado'
    ];
    const filas = funcionarios.map(funcionario => [
      funcionario.displayName,
      funcionario.email ?? '',
      funcionario.code ?? '',
      this.usuarioVinculado(funcionario),
      funcionario.isActive ? 'Activo' : 'Inactivo',
      funcionario.createdAt
    ]);

    return this.crearCsv(encabezados, filas);
  }

  private crearCsv(encabezados: string[], filas: unknown[][]): string {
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
