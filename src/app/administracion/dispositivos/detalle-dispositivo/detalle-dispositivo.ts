import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';
import {
  ModalMensaje,
  ModalMensajeTipo
} from '../../../compartidos/componentes/modal-mensaje/modal-mensaje';
import { MostrarErrores } from '../../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { extraerErrores } from '../../../compartidos/funciones/extraer-errores';
import {
  crearPayloadInstalacionDispositivo,
  crearUrlInstalacionDispositivo
} from '../../../seguridad/device-installation-package';
import {
  DispositivoAdministradoDTO,
  DispositivoConfiguracionDTO,
  FilaPantallaDTO,
  PantallaPublicaConfiguracionDTO,
  PaqueteProvisionamientoDispositivoDTO,
  SelectOptionDTO,
  ServicioTotemDTO,
  TipoDispositivoAdministrado,
  TotemConfiguracionDTO
} from '../../dispositivos';
import { DispositivosService } from '../../dispositivos.service';
import { crearQrSvg } from '../qr-code';

type TabDispositivo = 'general' | 'asignaciones' | 'instalacion' | 'seguridad' | 'estado';

interface ModalDetalleDispositivo {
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
  selector: 'app-detalle-dispositivo',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, MostrarErrores, ModalMensaje],
  templateUrl: './detalle-dispositivo.html',
  styleUrl: './detalle-dispositivo.css'
})
export class DetalleDispositivo implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  private dispositivosService = inject(DispositivosService);
  private subscription = new Subscription();

  tipo = signal<TipoDispositivoAdministrado>('TOTEM');
  deviceId = signal(0);
  tabActiva = signal<TabDispositivo>('general');
  dispositivo = signal<DispositivoConfiguracionDTO | null>(null);
  estadoOperativo = signal<DispositivoAdministradoDTO | null>(null);
  sedes = signal<SelectOptionDTO[]>([]);
  filas = signal<SelectOptionDTO[]>([]);
  serviciosFila = signal<SelectOptionDTO[]>([]);
  serviciosTotem = signal<ServicioTotemDTO[]>([]);
  filasPantalla = signal<FilaPantallaDTO[]>([]);
  paqueteProvisionamiento = signal<PaqueteProvisionamientoDispositivoDTO | null>(null);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  textoCopiado = signal<string | null>(null);
  cargando = signal(false);
  guardando = signal(false);
  cargandoAsignaciones = signal(false);
  modalConfirmacion = signal<ModalDetalleDispositivo | null>(null);

  esTotem = computed(() => this.tipo() === 'TOTEM');
  titulo = computed(() => this.dispositivo()?.name || this.tipoDispositivo());
  subtitulo = computed(() => {
    const dispositivo = this.dispositivo();
    return dispositivo ? `${dispositivo.code} · ${dispositivo.branchName}` : 'Cargando dispositivo';
  });
  estadoConexion = computed(() => {
    const estado = this.estadoOperativo();
    if (!estado) {
      return 'Sin lectura';
    }

    if (estado.connectivityStatus === 'ONLINE') {
      return 'Online';
    }

    return estado.connectivityStatus === 'WITHOUT_HEARTBEAT' ? 'Sin heartbeat' : 'Offline';
  });

  generalForm = this.fb.group({
    branchId: ['', [Validators.required]],
    code: ['', [Validators.required, Validators.maxLength(40)]],
    name: ['', [Validators.required, Validators.maxLength(120)]],
    locationDescription: ['', [Validators.maxLength(200)]],
    isActive: [true]
  });

  servicioTotemForm = this.fb.group({
    queueId: ['', [Validators.required]],
    queueServiceId: ['', [Validators.required]],
    sortOrder: [0],
    isVisible: [true]
  });

  filaPantallaForm = this.fb.group({
    queueId: ['', [Validators.required]]
  });

  rotacionForm = this.fb.group({
    reason: ['']
  });

  ngOnInit(): void {
    this.subscription.add(
      this.route.paramMap.subscribe(params => {
        const tipoRuta = this.route.snapshot.data['deviceType'] as TipoDispositivoAdministrado | undefined;
        const id = Number(params.get('deviceId'));

        if (!tipoRuta || !Number.isFinite(id) || id <= 0) {
          void this.router.navigate(['/404']);
          return;
        }

        this.tipo.set(tipoRuta);
        this.deviceId.set(id);
        this.aplicarTabInicial();
        this.cargarFicha();
      })
    );

    this.subscription.add(
      this.servicioTotemForm.controls.queueId.valueChanges.subscribe(value => {
        this.servicioTotemForm.controls.queueServiceId.setValue('', { emitEvent: false });
        this.cargarServiciosDeFila(this.numeroDesdeValor(value));
      })
    );
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }

  cambiarTab(tab: TabDispositivo): void {
    this.tabActiva.set(tab);
  }

  guardarGeneral(): void {
    const dispositivo = this.dispositivo();
    if (!dispositivo || this.generalForm.invalid || this.guardando()) {
      this.generalForm.markAllAsTouched();
      return;
    }

    const payload = {
      branchId: this.numeroDesdeValor(this.generalForm.controls.branchId.value) ?? 0,
      code: this.textoFormulario('code'),
      name: this.textoFormulario('name'),
      locationDescription: this.normalizarTexto(this.generalForm.controls.locationDescription.value),
      deviceSecret: null,
      isActive: this.generalForm.controls.isActive.value === true
    };

    const peticion: Observable<TotemConfiguracionDTO | PantallaPublicaConfiguracionDTO> = this.esTotem()
      ? this.dispositivosService.actualizarTotem(this.deviceId(), payload)
      : this.dispositivosService.actualizarPantalla(this.deviceId(), payload);

    this.guardando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    peticion.subscribe({
      next: (actualizado: TotemConfiguracionDTO | PantallaPublicaConfiguracionDTO) => {
        this.guardando.set(false);
        this.mensaje.set('Datos generales actualizados.');
        this.aplicarDispositivo(actualizado);
        this.cargarEstadoOperativo(actualizado);
        this.cargarFilas(actualizado.branchId);
        this.cargarAsignaciones(actualizado.branchId);
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  agregarServicioTotem(): void {
    const dispositivo = this.dispositivo();
    if (!dispositivo || this.servicioTotemForm.invalid || this.guardando()) {
      this.servicioTotemForm.markAllAsTouched();
      return;
    }

    const queueId = this.numeroDesdeValor(this.servicioTotemForm.controls.queueId.value) ?? 0;
    const queueServiceId = this.numeroDesdeValor(this.servicioTotemForm.controls.queueServiceId.value) ?? 0;
    const servicio = this.serviciosFila().find(item => Number(item.value) === queueServiceId);
    const serviceId = servicio?.serviceId ?? queueServiceId;

    this.guardando.set(true);
    this.errores.set([]);

    this.dispositivosService.crearServicioTotem({
      branchId: dispositivo.branchId,
      totemId: this.deviceId(),
      queueId,
      serviceId,
      sortOrder: this.numeroDesdeValor(this.servicioTotemForm.controls.sortOrder.value) ?? 0,
      isVisible: this.servicioTotemForm.controls.isVisible.value === true
    }).subscribe({
      next: () => {
        this.guardando.set(false);
        this.mensaje.set('Servicio agregado al totem.');
        this.servicioTotemForm.reset({ queueId: '', queueServiceId: '', sortOrder: 0, isVisible: true });
        this.cargarAsignaciones(dispositivo.branchId);
      },
      error: error => {
        this.guardando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  alternarServicioTotem(servicio: ServicioTotemDTO, visible: boolean): void {
    this.guardando.set(true);
    this.errores.set([]);

    this.dispositivosService.actualizarServicioTotem(servicio, {
      sortOrder: servicio.sortOrder,
      isVisible: visible
    }).subscribe({
      next: () => {
        this.guardando.set(false);
        this.mensaje.set(visible ? 'Servicio visible en el totem.' : 'Servicio oculto del totem.');
        this.cargarAsignaciones(servicio.branchId);
      },
      error: error => {
        this.guardando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  ocultarServicioTotem(servicio: ServicioTotemDTO): void {
    this.modalConfirmacion.set({
      tipo: 'warning',
      titulo: 'Ocultar servicio',
      mensaje: `El servicio "${servicio.serviceName}" dejara de mostrarse en este totem.`,
      detalles: ['La asignacion queda registrada y puede volver a mostrarse despues.'],
      textoConfirmar: 'Ocultar',
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.alternarServicioTotem(servicio, false)
    });
  }

  agregarFilaPantalla(): void {
    const dispositivo = this.dispositivo();
    if (!dispositivo || this.filaPantallaForm.invalid || this.guardando()) {
      this.filaPantallaForm.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.errores.set([]);

    this.dispositivosService.crearFilaPantalla({
      branchId: dispositivo.branchId,
      displayId: this.deviceId(),
      queueId: this.numeroDesdeValor(this.filaPantallaForm.controls.queueId.value) ?? 0
    }).subscribe({
      next: () => {
        this.guardando.set(false);
        this.mensaje.set('Fila agregada a la pantalla.');
        this.filaPantallaForm.reset({ queueId: '' });
        this.cargarAsignaciones(dispositivo.branchId);
      },
      error: error => {
        this.guardando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  eliminarFilaPantalla(fila: FilaPantallaDTO): void {
    this.modalConfirmacion.set({
      tipo: 'danger',
      titulo: 'Quitar fila',
      mensaje: `La fila "${fila.queueName}" dejara de aparecer en esta pantalla publica.`,
      detalles: ['Los llamados existentes no se modifican.'],
      textoConfirmar: 'Quitar',
      textoCancelar: 'Cancelar',
      mostrarCancelar: true,
      accionConfirmar: () => this.ejecutarEliminarFilaPantalla(fila)
    });
  }

  regenerarSecreto(): void {
    if (this.guardando()) {
      return;
    }

    const request = {
      reason: this.normalizarTexto(this.rotacionForm.controls.reason.value)
    };

    const peticion = this.esTotem()
      ? this.dispositivosService.regenerarSecretoTotem(this.deviceId(), request)
      : this.dispositivosService.regenerarSecretoPantalla(this.deviceId(), request);

    this.guardando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    peticion.subscribe({
      next: paquete => {
        this.guardando.set(false);
        this.paqueteProvisionamiento.set(paquete);
        this.mensaje.set('Secreto regenerado. Guarda el paquete antes de cerrar esta vista.');
        this.rotacionForm.reset({ reason: '' });
        this.cargarFicha();
        this.tabActiva.set('instalacion');
      },
      error: error => {
        this.guardando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  cerrarPaquete(): void {
    this.paqueteProvisionamiento.set(null);
    this.textoCopiado.set(null);
  }

  copiarSecreto(paquete: PaqueteProvisionamientoDispositivoDTO): void {
    this.copiarTexto(paquete.deviceSecret, 'Secreto copiado.');
  }

  copiarPaquete(paquete: PaqueteProvisionamientoDispositivoDTO): void {
    this.copiarTexto(this.crearTextoPaquete(paquete), 'Paquete copiado.');
  }

  copiarRutaInstalacion(paquete?: PaqueteProvisionamientoDispositivoDTO | null): void {
    this.copiarTexto(this.urlInstalacion(paquete ?? undefined), 'Ruta de instalacion copiada.');
  }

  qrInstalacionDataUri(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    const svg = crearQrSvg(this.urlQrInstalacion(paquete));
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  urlInstalacion(paquete?: PaqueteProvisionamientoDispositivoDTO): string {
    const origin = globalThis.location?.origin ?? '';
    const ruta = paquete ? this.rutaFrontendDispositivo(paquete.device.deviceType) : this.rutaFrontendActual();
    return `${origin}${ruta}`;
  }

  crearTextoPaquete(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    return JSON.stringify({
      sistema: 'TurnoSmart',
      versionPaquete: 1,
      tipo: paquete.device.deviceType,
      sede: paquete.device.branchName,
      branchId: paquete.device.branchId,
      deviceId: paquete.device.deviceId,
      codigo: paquete.device.code,
      secreto: paquete.deviceSecret,
      ruta: this.rutaFrontendDispositivo(paquete.device.deviceType),
      urlInstalacion: this.urlInstalacion(paquete),
      endpoint: paquete.loginEndpoint,
      qrPayload: this.crearPayloadQr(paquete),
      qrUrl: this.urlQrInstalacion(paquete),
      emitido: paquete.issuedAt
    }, null, 2);
  }

  confirmarModalConfirmacion(): void {
    const modal = this.modalConfirmacion();
    this.modalConfirmacion.set(null);
    modal?.accionConfirmar?.();
  }

  cerrarModalConfirmacion(): void {
    this.modalConfirmacion.set(null);
  }

  controlGeneral(nombre: string): FormControl {
    return this.generalForm.get(nombre) as FormControl;
  }

  controlServicio(nombre: string): FormControl {
    return this.servicioTotemForm.get(nombre) as FormControl;
  }

  controlFila(nombre: string): FormControl {
    return this.filaPantallaForm.get(nombre) as FormControl;
  }

  tipoDispositivo(tipo = this.tipo()): string {
    return tipo === 'PUBLIC_DISPLAY' ? 'Pantalla publica' : 'Totem';
  }

  claseConexion(): string {
    const estado = this.estadoOperativo()?.connectivityStatus;
    if (estado === 'ONLINE') {
      return 'badge badge--ok';
    }

    return estado === 'WITHOUT_HEARTBEAT' ? 'badge badge--warning' : 'badge badge--danger';
  }

  formatearUltimoHeartbeat(): string {
    const estado = this.estadoOperativo();
    if (!estado?.lastHeartbeatAt) {
      return 'Nunca';
    }

    const minutos = estado.minutesSinceHeartbeat;
    if (minutos === null || minutos === undefined) {
      return 'Registrado';
    }

    if (minutos < 1) {
      return 'Hace menos de 1 min';
    }

    if (minutos < 60) {
      return `Hace ${minutos} min`;
    }

    return `Hace ${(minutos / 60).toFixed(1)} h`;
  }

  servicioYaAsignado(opcion: SelectOptionDTO): boolean {
    const serviceId = opcion.serviceId ?? Number(opcion.value);
    const queueId = this.numeroDesdeValor(this.servicioTotemForm.controls.queueId.value);
    return this.serviciosTotem().some(item =>
      item.queueId === queueId &&
      item.serviceId === serviceId &&
      item.isVisible
    );
  }

  filaYaAsignada(queueId: number): boolean {
    return this.filasPantalla().some(item => item.queueId === queueId);
  }

  cargarFicha(): void {
    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.dispositivosService.obtenerSucursales().subscribe({
      next: sedes => {
        this.sedes.set(sedes);
        const peticion: Observable<TotemConfiguracionDTO | PantallaPublicaConfiguracionDTO> = this.esTotem()
          ? this.dispositivosService.obtenerTotem(this.deviceId())
          : this.dispositivosService.obtenerPantalla(this.deviceId());

        peticion.subscribe({
          next: (dispositivo: TotemConfiguracionDTO | PantallaPublicaConfiguracionDTO) => {
            this.aplicarDispositivo(dispositivo);
            this.cargarEstadoOperativo(dispositivo);
            this.cargarFilas(dispositivo.branchId);
            this.cargarAsignaciones(dispositivo.branchId);
            this.cargando.set(false);
          },
          error: (error: unknown) => {
            this.errores.set(extraerErrores(error));
            this.cargando.set(false);
          }
        });
      },
      error: (error: unknown) => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  private aplicarDispositivo(dispositivo: TotemConfiguracionDTO | PantallaPublicaConfiguracionDTO): void {
    this.dispositivo.set(dispositivo);
    this.generalForm.reset({
      branchId: String(dispositivo.branchId),
      code: dispositivo.code,
      name: dispositivo.name,
      locationDescription: dispositivo.locationDescription ?? '',
      isActive: dispositivo.isActive
    });
  }

  private cargarEstadoOperativo(dispositivo: DispositivoConfiguracionDTO): void {
    this.dispositivosService.obtener({
      page: 1,
      pageSize: 20,
      branchId: dispositivo.branchId,
      deviceType: this.tipo(),
      connectivityStatus: null,
      search: dispositivo.code,
      isActive: null,
      offlineMinutes: 15
    }).subscribe({
      next: resultado => {
        const estado = resultado.items.find(item =>
          item.deviceType === this.tipo() &&
          item.deviceId === this.deviceId()
        ) ?? null;
        this.estadoOperativo.set(estado);
      },
      error: () => this.estadoOperativo.set(null)
    });
  }

  private cargarFilas(branchId: number): void {
    this.dispositivosService.obtenerFilas(branchId).subscribe({
      next: filas => this.filas.set(filas),
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private cargarServiciosDeFila(queueId: number | null): void {
    const dispositivo = this.dispositivo();
    if (!dispositivo || !queueId) {
      this.serviciosFila.set([]);
      return;
    }

    this.dispositivosService.obtenerServiciosDeFila(dispositivo.branchId, queueId).subscribe({
      next: servicios => this.serviciosFila.set(servicios),
      error: error => this.errores.set(extraerErrores(error))
    });
  }

  private cargarAsignaciones(branchId: number): void {
    this.cargandoAsignaciones.set(true);

    if (this.esTotem()) {
      this.dispositivosService.obtenerServiciosTotem(branchId, this.deviceId()).subscribe({
        next: resultado => {
          this.serviciosTotem.set(resultado.items);
          this.cargandoAsignaciones.set(false);
        },
        error: (error: unknown) => {
          this.errores.set(extraerErrores(error));
          this.cargandoAsignaciones.set(false);
        }
      });
      return;
    }

    this.dispositivosService.obtenerFilasPantalla(branchId, this.deviceId()).subscribe({
      next: resultado => {
        this.filasPantalla.set(resultado.items);
        this.cargandoAsignaciones.set(false);
      },
      error: (error: unknown) => {
        this.errores.set(extraerErrores(error));
        this.cargandoAsignaciones.set(false);
      }
    });
  }

  private ejecutarEliminarFilaPantalla(fila: FilaPantallaDTO): void {
    this.guardando.set(true);
    this.errores.set([]);

    this.dispositivosService.eliminarFilaPantalla(fila).subscribe({
      next: () => {
        this.guardando.set(false);
        this.mensaje.set('Fila quitada de la pantalla.');
        this.cargarAsignaciones(fila.branchId);
      },
      error: error => {
        this.guardando.set(false);
        this.errores.set(extraerErrores(error));
      }
    });
  }

  private aplicarTabInicial(): void {
    const tab = this.route.snapshot.queryParamMap.get('tab') as TabDispositivo | null;
    if (tab === 'general' ||
      tab === 'asignaciones' ||
      tab === 'instalacion' ||
      tab === 'seguridad' ||
      tab === 'estado') {
      this.tabActiva.set(tab);
    } else {
      this.tabActiva.set('general');
    }
  }

  private rutaFrontendActual(): string {
    return this.rutaFrontendDispositivo(this.tipo());
  }

  private rutaFrontendDispositivo(tipo: TipoDispositivoAdministrado): string {
    return tipo === 'PUBLIC_DISPLAY' ? '/pantalla-publica' : '/totem';
  }

  private crearPayloadQr(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    return crearPayloadInstalacionDispositivo({
      deviceType: paquete.device.deviceType,
      branchId: paquete.device.branchId,
      deviceId: paquete.device.deviceId,
      code: paquete.device.code,
      secret: paquete.deviceSecret,
      route: this.rutaFrontendDispositivo(paquete.device.deviceType)
    });
  }

  private urlQrInstalacion(paquete: PaqueteProvisionamientoDispositivoDTO): string {
    return crearUrlInstalacionDispositivo(this.urlInstalacion(paquete), this.crearPayloadQr(paquete));
  }

  private copiarTexto(texto: string, mensaje: string): void {
    void navigator.clipboard?.writeText(texto);
    this.textoCopiado.set(mensaje);
  }

  private textoFormulario(nombre: string): string {
    const value = this.generalForm.get(nombre)?.value;
    return typeof value === 'string' ? value.trim() : '';
  }

  private normalizarTexto(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private numeroDesdeValor(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const numero = Number(value);
    return Number.isFinite(numero) ? numero : null;
  }
}
