import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, Subscription, forkJoin } from 'rxjs';
import {
  ModalMensaje,
  ModalMensajeTipo
} from '../../compartidos/componentes/modal-mensaje/modal-mensaje';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { SelectBuscador, SelectBuscadorOption } from '../../compartidos/componentes/select-buscador/select-buscador';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { SeguridadService } from '../../seguridad/seguridad.service';
import {
  SelectAdministracionDTO,
  StaffBranchDTO,
  StaffQueueDTO,
  CrearUsuarioRequest,
  RolUsuarioDTO,
  UsuarioAdministracionDTO
} from '../usuarios';
import { UsuariosService } from '../usuarios.service';

interface ModalUsuarios {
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
  selector: 'app-usuarios',
  imports: [DatePipe, ReactiveFormsModule, MostrarErrores, ModalMensaje, SelectBuscador],
  templateUrl: './usuarios.html',
  styleUrl: './usuarios.css'
})
export class Usuarios implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private usuariosService = inject(UsuariosService);
  private seguridadService = inject(SeguridadService);
  private permisosSubscription = new Subscription();

  usuarios = signal<UsuarioAdministracionDTO[]>([]);
  roles = signal<RolUsuarioDTO[]>([]);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargando = signal(false);
  guardando = signal(false);
  cargandoOpciones = signal(false);
  modalAbierto = signal(false);
  modalConfirmacion = signal<ModalUsuarios | null>(null);
  editando = signal<UsuarioAdministracionDTO | null>(null);
  resetUsuario = signal<UsuarioAdministracionDTO | null>(null);
  permisosUsuario = signal<UsuarioAdministracionDTO | null>(null);
  sedesFuncionario = signal<StaffBranchDTO[]>([]);
  filasFuncionario = signal<StaffQueueDTO[]>([]);
  opcionesSedes = signal<SelectAdministracionDTO[]>([]);
  opcionesFilas = signal<SelectAdministracionDTO[]>([]);
  cargandoPermisos = signal(false);
  buscandoSedes = signal(false);
  buscandoFilas = signal(false);
  guardandoSede = signal(false);
  guardandoFila = signal(false);
  seleccionados = signal<Set<string>>(new Set());
  pagina = signal(1);
  totalCount = signal(0);
  totalPages = signal(0);
  readonly pageSize = 20;
  rolesOpciones = computed<SelectBuscadorOption[]>(() =>
    this.roles().map(rol => ({
      value: rol.value,
      label: rol.label
    })));
  usuariosActivosPagina = computed(() => this.usuarios().filter(usuario => !usuario.isLockedOut).length);
  usuariosBloqueadosPagina = computed(() => this.usuarios().filter(usuario => usuario.isLockedOut).length);
  funcionariosActivosPagina = computed(() =>
    this.usuarios().filter(usuario => Boolean(usuario.staffId && usuario.staffIsActive)).length);
  usuariosSinFuncionarioPagina = computed(() => this.usuarios().filter(usuario => !usuario.staffId).length);
  totalSeleccionados = computed(() => this.seleccionados().size);
  usuariosSeleccionablesPagina = computed(() => this.usuarios().filter(usuario => this.puedeSeleccionarUsuario(usuario)));
  todosPaginaSeleccionados = computed(() => {
    const seleccionables = this.usuariosSeleccionablesPagina();
    return seleccionables.length > 0 &&
      seleccionables.every(usuario => this.seleccionados().has(this.claveSeleccion(usuario)));
  });

  filtrosForm = this.fb.group({
    search: [''],
    branchId: [''],
    role: [''],
    isLockedOut: [''],
    hasActiveStaff: ['']
  });

  form = this.crearFormulario();

  resetForm = this.fb.group({
    newPassword: ['', [Validators.required, Validators.minLength(8)]]
  });

  sedeForm = this.fb.group({
    branchId: ['', [Validators.required]],
    isDefault: [false]
  });

  filaForm = this.fb.group({
    branchId: ['', [Validators.required]],
    queueId: ['', [Validators.required]],
    canCall: [true]
  });

  sedesActivasOpciones = computed<SelectBuscadorOption[]>(() =>
    this.sedesFuncionario()
      .filter(sede => sede.isActive)
      .map(sede => ({
        value: sede.branchId,
        label: this.etiquetaSedeAsignada(sede),
        branchId: sede.branchId,
        isActive: sede.isActive
      })));

  ngOnInit(): void {
    this.cargarRoles();
    this.cargarSedes();
    this.cargarUsuarios();
    this.permisosSubscription.add(
      this.filaForm.controls.branchId.valueChanges.subscribe(valor => {
        this.filaForm.controls.queueId.setValue('', { emitEvent: false });
        this.cargarFilasDisponibles(this.numeroDesdeValor(valor));
      })
    );
  }

  ngOnDestroy(): void {
    this.permisosSubscription.unsubscribe();
  }

  buscar(): void {
    this.pagina.set(1);
    this.cargarUsuarios();
  }

  limpiar(): void {
    this.filtrosForm.reset({
      search: '',
      branchId: '',
      role: '',
      isLockedOut: '',
      hasActiveStaff: ''
    });
    this.buscar();
  }

  alternarSeleccion(usuario: UsuarioAdministracionDTO, seleccionado: boolean): void {
    if (!this.puedeSeleccionarUsuario(usuario)) {
      return;
    }

    const clave = this.claveSeleccion(usuario);
    this.seleccionados.update(actual => {
      const siguiente = new Set(actual);
      seleccionado ? siguiente.add(clave) : siguiente.delete(clave);
      return siguiente;
    });
  }

  alternarSeleccionPagina(seleccionado: boolean): void {
    this.seleccionados.update(actual => {
      const siguiente = new Set(actual);
      this.usuariosSeleccionablesPagina().forEach(usuario => {
        const clave = this.claveSeleccion(usuario);
        seleccionado ? siguiente.add(clave) : siguiente.delete(clave);
      });
      return siguiente;
    });
  }

  estaSeleccionado(usuario: UsuarioAdministracionDTO): boolean {
    return this.seleccionados().has(this.claveSeleccion(usuario));
  }

  limpiarSeleccion(): void {
    this.seleccionados.set(new Set());
  }

  puedeSeleccionarUsuario(usuario: UsuarioAdministracionDTO): boolean {
    return !usuario.isLockedOut;
  }

  exportarSeleccionCsv(): void {
    const usuarios = this.usuariosSeleccionados();
    if (usuarios.length === 0) {
      return;
    }

    const blob = new Blob([this.crearCsvUsuarios(usuarios)], { type: 'text/csv;charset=utf-8' });
    this.descargarBlob(blob, `usuarios-${this.fechaActual()}.csv`);
    this.mensaje.set(`${usuarios.length} usuarios exportados.`);
  }

  desactivarSeleccionados(): void {
    const usuarios = this.usuariosSeleccionados().filter(usuario => this.puedeSeleccionarUsuario(usuario));
    if (usuarios.length === 0) {
      return;
    }

    this.modalConfirmacion.set({
      tipo: 'danger',
      titulo: 'Desactivar usuarios seleccionados',
      mensaje: `${usuarios.length} cuentas dejaran de poder operar el sistema.`,
      detalles: [
        'Esta accion tambien puede dejar inactivos los funcionarios asociados.',
        ...usuarios.slice(0, 5).map(usuario => usuario.email),
        ...(usuarios.length > 5 ? [`Y ${usuarios.length - 5} usuarios mas.`] : [])
      ],
      textoConfirmar: 'Desactivar seleccion',
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarDesactivacionMasiva(usuarios)
    });
  }

  paginaAnterior(): void {
    if (this.pagina() <= 1) {
      return;
    }

    this.pagina.update(valor => valor - 1);
    this.cargarUsuarios();
  }

  paginaSiguiente(): void {
    if (this.pagina() >= this.totalPages()) {
      return;
    }

    this.pagina.update(valor => valor + 1);
    this.cargarUsuarios();
  }

  abrirNuevo(): void {
    this.editando.set(null);
    this.form = this.crearFormulario();
    this.errores.set([]);
    this.mensaje.set(null);
    this.modalAbierto.set(true);
  }

  abrirEdicion(usuario: UsuarioAdministracionDTO): void {
    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.usuariosService.obtenerPorId(usuario.userId).subscribe({
      next: detalle => {
        this.editando.set(detalle);
        this.form = this.crearFormulario(detalle);
        this.modalAbierto.set(true);
        this.cargando.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  cerrarModal(): void {
    if (this.guardando()) {
      return;
    }

    this.modalAbierto.set(false);
    this.editando.set(null);
  }

  guardar(): void {
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }

    const usuario = this.editando();
    const roles = this.rolesSeleccionados();
    if (roles.length === 0) {
      this.errores.set(['Debes seleccionar al menos un rol.']);
      return;
    }

    this.guardando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    const peticion = usuario
      ? this.usuariosService.actualizar(usuario.userId, {
        email: this.textoFormulario('email'),
        displayName: this.textoFormulario('displayName'),
        roles,
        emailConfirmed: this.booleanFormulario('emailConfirmed'),
        isLockedOut: this.booleanFormulario('isLockedOut'),
        staffIsActive: this.booleanFormulario('staffIsActive')
      })
      : this.usuariosService.crear(this.crearPayloadCreacion(roles));

    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.modalAbierto.set(false);
        this.editando.set(null);
        this.mensaje.set(usuario ? 'Usuario actualizado.' : 'Usuario creado.');
        this.cargarUsuarios();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardando.set(false);
      }
    });
  }

  desactivar(usuario: UsuarioAdministracionDTO): void {
    if (!this.puedeSeleccionarUsuario(usuario)) {
      return;
    }

    this.modalConfirmacion.set({
      tipo: 'danger',
      titulo: 'Desactivar usuario',
      mensaje: `El usuario ${usuario.email} no podra operar el sistema hasta que vuelva a ser habilitado.`,
      detalles: ['Esta accion tambien puede dejar inactivo al funcionario asociado.'],
      textoConfirmar: 'Desactivar',
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarDesactivacion(usuario)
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

  abrirReset(usuario: UsuarioAdministracionDTO): void {
    this.resetUsuario.set(usuario);
    this.resetForm.reset({ newPassword: '' });
    this.errores.set([]);
    this.mensaje.set(null);
  }

  cerrarReset(): void {
    if (this.guardando()) {
      return;
    }

    this.resetUsuario.set(null);
  }

  resetearContrasena(): void {
    const usuario = this.resetUsuario();
    if (!usuario || this.resetForm.invalid || this.guardando()) {
      this.resetForm.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.usuariosService.resetearContrasena(usuario.userId, {
      newPassword: this.normalizarTexto(this.resetForm.controls.newPassword.value) ?? ''
    }).subscribe({
      next: () => {
        this.guardando.set(false);
        this.resetUsuario.set(null);
        this.mensaje.set('Contrasena reiniciada.');
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardando.set(false);
      }
    });
  }

  abrirPermisos(usuario: UsuarioAdministracionDTO): void {
    if (!usuario.staffId) {
      this.modalConfirmacion.set({
        tipo: 'warning',
        titulo: 'Usuario sin funcionario',
        mensaje: 'Para asignar sedes y filas primero debe existir una ficha de funcionario vinculada.',
        detalles: ['Edita el usuario o crea el funcionario asociado antes de configurar permisos operativos.'],
        textoConfirmar: 'Entendido',
        mostrarCancelar: false
      });
      return;
    }

    this.permisosUsuario.set(usuario);
    const branchId = this.seguridadService.valorSedePredeterminada();
    this.sedeForm.reset({ branchId, isDefault: false });
    this.filaForm.reset({ branchId, queueId: '', canCall: true }, { emitEvent: false });
    this.opcionesFilas.set([]);
    this.errores.set([]);
    this.mensaje.set(null);
    this.cargarFichaPermisos(usuario.staffId);
  }

  cerrarPermisos(): void {
    if (this.guardandoSede() || this.guardandoFila()) {
      return;
    }

    this.permisosUsuario.set(null);
    this.sedesFuncionario.set([]);
    this.filasFuncionario.set([]);
    this.opcionesFilas.set([]);
  }

  guardarSedePermiso(): void {
    const usuario = this.permisosUsuario();
    const staffId = usuario?.staffId;
    const branchId = this.numeroDesdeValor(this.sedeForm.controls.branchId.value);
    if (!staffId || !branchId || this.sedeForm.invalid || this.guardandoSede()) {
      this.sedeForm.markAllAsTouched();
      return;
    }

    this.guardandoSede.set(true);
    this.errores.set([]);

    const existente = this.sedesFuncionario().find(item => item.branchId === branchId);
    const request = {
      isDefault: Boolean(this.sedeForm.controls.isDefault.value),
      isActive: true
    };
    const peticion = existente
      ? this.usuariosService.actualizarSedeFuncionario(staffId, branchId, request)
      : this.usuariosService.asignarSedeFuncionario({ staffId, branchId, ...request });

    peticion.subscribe({
      next: () => {
        this.guardandoSede.set(false);
        this.sedeForm.reset({ branchId: this.seguridadService.valorSedePredeterminada(), isDefault: false });
        this.mensaje.set(existente ? 'Sede actualizada.' : 'Sede asignada.');
        this.recargarAsignacionesPermisos(staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoSede.set(false);
      }
    });
  }

  alternarSedePermiso(asignacion: StaffBranchDTO): void {
    const staffId = asignacion.staffId;
    const peticion: Observable<unknown> = asignacion.isActive
      ? this.usuariosService.desactivarSedeFuncionario(staffId, asignacion.branchId)
      : this.usuariosService.actualizarSedeFuncionario(staffId, asignacion.branchId, {
        isDefault: false,
        isActive: true
      });

    this.cargandoPermisos.set(true);
    this.errores.set([]);
    peticion.subscribe({
      next: () => {
        this.mensaje.set(asignacion.isActive ? 'Sede desactivada para el funcionario.' : 'Sede reactivada.');
        this.recargarAsignacionesPermisos(staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoPermisos.set(false);
      }
    });
  }

  marcarSedePrincipal(asignacion: StaffBranchDTO): void {
    if (asignacion.isDefault && asignacion.isActive) {
      return;
    }

    this.cargandoPermisos.set(true);
    this.errores.set([]);
    this.usuariosService.actualizarSedeFuncionario(asignacion.staffId, asignacion.branchId, {
      isDefault: true,
      isActive: true
    }).subscribe({
      next: () => {
        this.mensaje.set('Sede principal actualizada.');
        this.recargarAsignacionesPermisos(asignacion.staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoPermisos.set(false);
      }
    });
  }

  guardarFilaPermiso(): void {
    const usuario = this.permisosUsuario();
    const staffId = usuario?.staffId;
    const branchId = this.numeroDesdeValor(this.filaForm.controls.branchId.value);
    const queueId = this.numeroDesdeValor(this.filaForm.controls.queueId.value);
    if (!staffId || !branchId || !queueId || this.filaForm.invalid || this.guardandoFila()) {
      this.filaForm.markAllAsTouched();
      return;
    }

    const sedeActiva = this.sedesFuncionario().some(item => item.branchId === branchId && item.isActive);
    if (!sedeActiva) {
      this.errores.set(['Antes de asignar filas, habilita la sede para este funcionario.']);
      return;
    }

    this.guardandoFila.set(true);
    this.errores.set([]);

    const existente = this.filasFuncionario().find(item => item.branchId === branchId && item.queueId === queueId);
    const request = {
      canCall: Boolean(this.filaForm.controls.canCall.value),
      isActive: true
    };
    const peticion = existente
      ? this.usuariosService.actualizarFilaFuncionario(staffId, branchId, queueId, request)
      : this.usuariosService.asignarFilaFuncionario({ staffId, branchId, queueId, ...request });

    peticion.subscribe({
      next: () => {
        this.guardandoFila.set(false);
        const branchId = this.seguridadService.valorSedePredeterminada();
        this.filaForm.reset({
          branchId,
          queueId: '',
          canCall: true
        }, { emitEvent: false });
        this.cargarFilasDisponibles(this.numeroDesdeValor(branchId));
        this.mensaje.set(existente ? 'Fila actualizada.' : 'Fila asignada.');
        this.recargarAsignacionesPermisos(staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoFila.set(false);
      }
    });
  }

  alternarFilaPermiso(asignacion: StaffQueueDTO): void {
    const peticion: Observable<unknown> = asignacion.isActive
      ? this.usuariosService.desactivarFilaFuncionario(asignacion.staffId, asignacion.branchId, asignacion.queueId)
      : this.usuariosService.actualizarFilaFuncionario(asignacion.staffId, asignacion.branchId, asignacion.queueId, {
        canCall: asignacion.canCall,
        isActive: true
      });

    this.cargandoPermisos.set(true);
    this.errores.set([]);
    peticion.subscribe({
      next: () => {
        this.mensaje.set(asignacion.isActive ? 'Fila desactivada.' : 'Fila reactivada.');
        this.recargarAsignacionesPermisos(asignacion.staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoPermisos.set(false);
      }
    });
  }

  alternarPuedeLlamar(asignacion: StaffQueueDTO): void {
    this.cargandoPermisos.set(true);
    this.errores.set([]);
    this.usuariosService.actualizarFilaFuncionario(
      asignacion.staffId,
      asignacion.branchId,
      asignacion.queueId,
      {
        canCall: !asignacion.canCall,
        isActive: asignacion.isActive
      }
    ).subscribe({
      next: () => {
        this.mensaje.set('Permiso de llamado actualizado.');
        this.recargarAsignacionesPermisos(asignacion.staffId);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoPermisos.set(false);
      }
    });
  }

  sedeControl(nombre: string): FormControl {
    return this.sedeForm.get(nombre) as FormControl;
  }

  filaControl(nombre: string): FormControl {
    return this.filaForm.get(nombre) as FormControl;
  }

  control(nombre: string): FormControl {
    return this.form.get(nombre) as FormControl;
  }

  resetControl(nombre: string): FormControl {
    return this.resetForm.get(nombre) as FormControl;
  }

  buscarSedesSelect(search: string): void {
    this.buscandoSedes.set(true);
    this.usuariosService.obtenerSedes(this.normalizarTexto(search)).subscribe({
      next: opciones => {
        this.opcionesSedes.set(this.mezclarOpciones(this.opcionesSedes(), opciones));
        this.buscandoSedes.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.buscandoSedes.set(false);
      }
    });
  }

  buscarFilasSelect(search: string): void {
    this.cargarFilasDisponibles(
      this.numeroDesdeValor(this.filaForm.controls.branchId.value),
      this.normalizarTexto(search)
    );
  }

  estadoUsuario(usuario: UsuarioAdministracionDTO): string {
    return usuario.isLockedOut ? 'Bloqueado' : 'Activo';
  }

  estadoStaff(usuario: UsuarioAdministracionDTO): string {
    if (!usuario.staffId) {
      return 'Sin funcionario';
    }

    return usuario.staffIsActive ? 'Funcionario activo' : 'Funcionario inactivo';
  }

  inicialesUsuario(usuario: UsuarioAdministracionDTO): string {
    const nombre = usuario.displayName || usuario.email || usuario.userName;
    const partes = nombre
      .split(/[\s@._-]+/)
      .map(parte => parte.trim())
      .filter(Boolean);

    return partes
      .slice(0, 2)
      .map(parte => parte[0])
      .join('')
      .toUpperCase() || 'US';
  }

  rolSeleccionado(rol: string): boolean {
    return this.rolesSeleccionados().includes(rol);
  }

  alternarRol(rol: string): void {
    const seleccionados = new Set(this.rolesSeleccionados());
    seleccionados.has(rol) ? seleccionados.delete(rol) : seleccionados.add(rol);
    this.form.controls.roles.setValue(Array.from(seleccionados));
    this.form.controls.roles.markAsTouched();
  }

  descripcionRol(rol: RolUsuarioDTO): string {
    return rol.description || this.descripcionRolPorDefecto(rol.value);
  }

  private cargarFichaPermisos(staffId: number): void {
    this.cargandoPermisos.set(true);

    forkJoin({
      sedes: this.usuariosService.obtenerSedesFuncionario(staffId),
      filas: this.usuariosService.obtenerFilasFuncionario(staffId),
      opcionesSedes: this.usuariosService.obtenerSedes()
    }).subscribe({
      next: resultado => {
        this.sedesFuncionario.set(resultado.sedes.items);
        this.filasFuncionario.set(resultado.filas.items);
        this.opcionesSedes.set(resultado.opcionesSedes);
        this.aplicarSedePredeterminadaPermisos();
        this.cargandoPermisos.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoPermisos.set(false);
      }
    });
  }

  private recargarAsignacionesPermisos(staffId: number): void {
    forkJoin({
      sedes: this.usuariosService.obtenerSedesFuncionario(staffId),
      filas: this.usuariosService.obtenerFilasFuncionario(staffId)
    }).subscribe({
      next: resultado => {
        this.sedesFuncionario.set(resultado.sedes.items);
        this.filasFuncionario.set(resultado.filas.items);
        this.cargandoPermisos.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoPermisos.set(false);
      }
    });
  }

  private cargarFilasDisponibles(branchId: number | null, search: string | null = null): void {
    if (!branchId) {
      this.opcionesFilas.set([]);
      return;
    }

    this.buscandoFilas.set(true);
    this.usuariosService.obtenerFilas(branchId, search).subscribe({
      next: opciones => {
        this.opcionesFilas.set(search ? this.mezclarOpciones(this.opcionesFilas(), opciones) : opciones);
        this.buscandoFilas.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.buscandoFilas.set(false);
      }
    });
  }

  private aplicarSedePredeterminadaPermisos(): void {
    if (!this.seguridadService.debePreseleccionarSede()) {
      return;
    }

    const branchId = this.seguridadService.valorSedePredeterminada();
    if (!this.sedeForm.controls.branchId.value) {
      this.sedeForm.patchValue({ branchId }, { emitEvent: false });
    }
    if (!this.filaForm.controls.branchId.value) {
      this.filaForm.patchValue({ branchId }, { emitEvent: false });
      this.cargarFilasDisponibles(this.seguridadService.sedePredeterminadaId());
    } else if (this.opcionesFilas().length === 0) {
      this.cargarFilasDisponibles(this.numeroDesdeValor(this.filaForm.controls.branchId.value));
    }
  }

  private numeroDesdeValor(valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }

    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
  }

  private cargarRoles(): void {
    this.cargandoOpciones.set(true);
    this.usuariosService.obtenerRoles().subscribe({
      next: roles => {
        this.roles.set(roles);
        this.cargandoOpciones.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargandoOpciones.set(false);
      }
    });
  }

  private cargarSedes(): void {
    this.buscandoSedes.set(true);
    this.usuariosService.obtenerSedes().subscribe({
      next: opciones => {
        this.opcionesSedes.set(opciones);
        this.buscandoSedes.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.buscandoSedes.set(false);
      }
    });
  }

  private ejecutarDesactivacion(usuario: UsuarioAdministracionDTO): void {
    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.usuariosService.desactivar(usuario.userId).subscribe({
      next: () => {
        this.mensaje.set('Usuario desactivado.');
        this.cargarUsuarios();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private cargarUsuarios(): void {
    this.cargando.set(true);
    this.errores.set([]);

    this.usuariosService.obtener({
      page: this.pagina(),
      pageSize: this.pageSize,
      search: this.normalizarTexto(this.filtrosForm.controls.search.value),
      branchId: this.numeroDesdeValor(this.filtrosForm.controls.branchId.value),
      role: this.normalizarTexto(this.filtrosForm.controls.role.value),
      isLockedOut: this.normalizarBoolean(this.filtrosForm.controls.isLockedOut.value),
      hasActiveStaff: this.normalizarBoolean(this.filtrosForm.controls.hasActiveStaff.value)
    }).subscribe({
      next: resultado => {
        this.usuarios.set(resultado.items);
        this.totalCount.set(resultado.totalCount);
        this.totalPages.set(resultado.totalPages);
        this.limpiarSeleccion();
        this.cargando.set(false);
      },
      error: error => {
        this.usuarios.set([]);
        this.totalCount.set(0);
        this.totalPages.set(0);
        this.limpiarSeleccion();
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private ejecutarDesactivacionMasiva(usuarios: UsuarioAdministracionDTO[]): void {
    if (usuarios.length === 0) {
      return;
    }

    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    forkJoin(usuarios.map(usuario => this.usuariosService.desactivar(usuario.userId))).subscribe({
      next: () => {
        this.limpiarSeleccion();
        this.mensaje.set(`${usuarios.length} usuarios desactivados.`);
        this.cargarUsuarios();
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private crearFormulario(usuario?: UsuarioAdministracionDTO) {
    return this.fb.group({
      email: [usuario?.email ?? '', [Validators.required, Validators.email, Validators.maxLength(256)]],
      password: ['', usuario ? [Validators.minLength(8)] : [Validators.required, Validators.minLength(8)]],
      displayName: [usuario?.displayName ?? '', [Validators.required, Validators.maxLength(150)]],
      roles: new FormControl<string[]>(usuario?.roles ? [...usuario.roles] : [], {
        nonNullable: true,
        validators: [Validators.required]
      }),
      emailConfirmed: [usuario?.emailConfirmed ?? true],
      createStaff: [true],
      staffCode: ['', [Validators.maxLength(30)]],
      staffIsActive: [usuario?.staffIsActive ?? true],
      isLockedOut: [usuario?.isLockedOut ?? false]
    });
  }

  private crearPayloadCreacion(roles: string[]): CrearUsuarioRequest {
    return {
      email: this.textoFormulario('email'),
      password: this.textoFormulario('password'),
      displayName: this.textoFormulario('displayName'),
      roles,
      emailConfirmed: this.booleanFormulario('emailConfirmed'),
      createStaff: this.booleanFormulario('createStaff'),
      staffCode: this.normalizarTexto(this.form.controls.staffCode.value),
      staffIsActive: this.booleanFormulario('staffIsActive')
    };
  }

  private rolesSeleccionados(): string[] {
    const roles = this.form.controls.roles.value;
    return Array.isArray(roles)
      ? roles.filter(rol => Boolean(this.normalizarTexto(rol)))
      : [];
  }

  private descripcionRolPorDefecto(rol: string): string {
    if (rol === 'SuperAdmin') {
      return 'Acceso total a seguridad, configuracion y operacion.';
    }

    if (rol === 'AdministradorSede') {
      return 'Administra usuarios, funcionarios y configuracion de sus sedes.';
    }

    if (rol === 'Supervisor') {
      return 'Supervisa filas, sesiones, auditoria y reportes operativos.';
    }

    if (rol === 'Funcionario') {
      return 'Opera ventanillas y atiende tickets asignados.';
    }

    return 'Permiso del sistema.';
  }

  private textoFormulario(nombre: string): string {
    return this.normalizarTexto(this.form.get(nombre)?.value) ?? '';
  }

  private booleanFormulario(nombre: string): boolean {
    return Boolean(this.form.get(nombre)?.value);
  }

  private normalizarBoolean(valor: unknown): boolean | null {
    if (valor === null || valor === undefined || valor === '') {
      return null;
    }

    return String(valor).toLowerCase() === 'true';
  }

  private normalizarTexto(valor: unknown): string | null {
    if (typeof valor !== 'string') {
      return null;
    }

    const texto = valor.trim();
    return texto ? texto : null;
  }

  private etiquetaSedeAsignada(sede: StaffBranchDTO): string {
    const opcion = this.opcionesSedes().find(item => Number(item.value) === sede.branchId);
    return opcion?.label ?? sede.branchName;
  }

  private mezclarOpciones(actuales: SelectAdministracionDTO[], nuevas: SelectAdministracionDTO[]): SelectAdministracionDTO[] {
    const map = new Map<string, SelectAdministracionDTO>();
    [...actuales, ...nuevas].forEach(opcion => map.set(String(opcion.value), opcion));
    return Array.from(map.values()).sort((left, right) => left.label.localeCompare(right.label));
  }

  private usuariosSeleccionados(): UsuarioAdministracionDTO[] {
    const seleccion = this.seleccionados();
    return this.usuarios().filter(usuario => seleccion.has(this.claveSeleccion(usuario)));
  }

  private claveSeleccion(usuario: UsuarioAdministracionDTO): string {
    return usuario.userId;
  }

  private crearCsvUsuarios(usuarios: UsuarioAdministracionDTO[]): string {
    const encabezados = [
      'Correo',
      'Nombre',
      'Roles',
      'Estado',
      'Funcionario',
      'Correo confirmado',
      'Bloqueo hasta'
    ];
    const filas = usuarios.map(usuario => [
      usuario.email,
      usuario.displayName || usuario.userName,
      usuario.roles.join(', '),
      this.estadoUsuario(usuario),
      this.estadoStaff(usuario),
      usuario.emailConfirmed ? 'Si' : 'No',
      usuario.lockoutEnd ?? ''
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
