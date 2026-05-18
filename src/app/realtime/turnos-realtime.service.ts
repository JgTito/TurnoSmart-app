import { inject, Injectable, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { environment } from '../../environments/environment';
import { OperacionService } from '../operacion/operacion.service';
import { DeviceAuthService } from '../seguridad/device-auth.service';
import { SeguridadService } from '../seguridad/seguridad.service';
import {
  CounterSessionClosedRealtimeDTO,
  CounterSessionOpenedRealtimeDTO,
  CounterSessionPausedRealtimeDTO,
  CounterSessionResumedRealtimeDTO,
  DeviceStatusRealtimeDTO,
  eventosTurnosRealtime,
  FilaRealtimeSubscription,
  PantallaPublicaRealtimeSubscription,
  QueuePausedRealtimeDTO,
  QueueResumedRealtimeDTO,
  TicketCalledRealtimeDTO,
  TicketIssuedRealtimeDTO,
  TicketTransferredRealtimeDTO,
  TicketUpdatedRealtimeDTO
} from './realtime';

@Injectable({ providedIn: 'root' })
export class TurnosRealtimeService {
  private seguridadService = inject(SeguridadService);
  private deviceAuthService = inject(DeviceAuthService);
  private operacionService = inject(OperacionService);
  private hub?: HubConnection;
  private hubPantallaPublica?: HubConnection;
  private iniciando?: Promise<void>;
  private iniciandoPantallaPublica?: Promise<void>;
  private tokenPantallaPublicaActual: string | null = null;
  private readonly sedes = new Set<number>();
  private readonly filas = new Map<string, FilaRealtimeSubscription>();
  private readonly pantallasPublicas = new Map<string, PantallaPublicaRealtimeSubscription>();
  private readonly ticketIssuedSubject = new Subject<TicketIssuedRealtimeDTO>();
  private readonly ticketUpdatedSubject = new Subject<TicketUpdatedRealtimeDTO>();
  private readonly ticketCalledSubject = new Subject<TicketCalledRealtimeDTO>();
  private readonly ticketTransferredSubject = new Subject<TicketTransferredRealtimeDTO>();
  private readonly publicDisplayTicketCalledSubject = new Subject<TicketCalledRealtimeDTO>();
  private readonly counterSessionOpenedSubject = new Subject<CounterSessionOpenedRealtimeDTO>();
  private readonly counterSessionClosedSubject = new Subject<CounterSessionClosedRealtimeDTO>();
  private readonly counterSessionPausedSubject = new Subject<CounterSessionPausedRealtimeDTO>();
  private readonly counterSessionResumedSubject = new Subject<CounterSessionResumedRealtimeDTO>();
  private readonly queuePausedSubject = new Subject<QueuePausedRealtimeDTO>();
  private readonly queueResumedSubject = new Subject<QueueResumedRealtimeDTO>();
  private readonly deviceOnlineSubject = new Subject<DeviceStatusRealtimeDTO>();
  private readonly deviceOfflineSubject = new Subject<DeviceStatusRealtimeDTO>();

  readonly conectado = signal(false);
  readonly reconectando = signal(false);
  readonly errorConexion = signal<string | null>(null);
  readonly ticketIssued$ = this.ticketIssuedSubject.asObservable();
  readonly ticketUpdated$ = this.ticketUpdatedSubject.asObservable();
  readonly ticketCalled$ = this.ticketCalledSubject.asObservable();
  readonly ticketTransferred$ = this.ticketTransferredSubject.asObservable();
  readonly publicDisplayTicketCalled$ = this.publicDisplayTicketCalledSubject.asObservable();
  readonly counterSessionOpened$ = this.counterSessionOpenedSubject.asObservable();
  readonly counterSessionClosed$ = this.counterSessionClosedSubject.asObservable();
  readonly counterSessionPaused$ = this.counterSessionPausedSubject.asObservable();
  readonly counterSessionResumed$ = this.counterSessionResumedSubject.asObservable();
  readonly queuePaused$ = this.queuePausedSubject.asObservable();
  readonly queueResumed$ = this.queueResumedSubject.asObservable();
  readonly deviceOnline$ = this.deviceOnlineSubject.asObservable();
  readonly deviceOffline$ = this.deviceOfflineSubject.asObservable();

  async iniciar(): Promise<void> {
    if (this.hub?.state === HubConnectionState.Connected) {
      return;
    }

    if (this.iniciando) {
      return this.iniciando;
    }

    if (!this.seguridadService.obtenerToken()) {
      this.errorConexion.set('No hay token disponible para realtime.');
      return Promise.reject(new Error('No hay token disponible para realtime.'));
    }

    if (!this.hub || this.hub.state === HubConnectionState.Disconnected) {
      this.crearConexion();
    }

    const hub = this.hub;
    if (!hub) {
      return Promise.reject(new Error('No se pudo crear la conexion realtime.'));
    }

    this.iniciando = hub.start()
      .then(() => {
        this.conectado.set(true);
        this.reconectando.set(false);
        this.errorConexion.set(null);
        return this.reenviarSuscripciones();
      })
      .catch(error => {
        this.conectado.set(false);
        this.reconectando.set(false);
        this.errorConexion.set(this.normalizarError(error));
        this.registrarEventoRealtime('SIGNALR_START_ERROR', 'ERROR', 'USER_REALTIME', error);
        throw error;
      })
      .finally(() => {
        this.iniciando = undefined;
      });

    return this.iniciando;
  }

  async detener(): Promise<void> {
    this.sedes.clear();
    this.filas.clear();

    if (this.hub && this.hub.state !== HubConnectionState.Disconnected) {
      await this.hub.stop();
    }

    await this.detenerPantallaPublica();
  }

  async detenerPantallaPublica(): Promise<void> {
    this.pantallasPublicas.clear();
    this.tokenPantallaPublicaActual = null;

    if (!this.hubPantallaPublica || this.hubPantallaPublica.state === HubConnectionState.Disconnected) {
      return;
    }

    await this.hubPantallaPublica.stop();
  }

  async unirSede(branchId: number): Promise<void> {
    if (!this.esIdValido(branchId)) {
      return;
    }

    this.sedes.add(branchId);
    await this.invocar('JoinBranch', branchId);
  }

  async salirSede(branchId: number): Promise<void> {
    if (!this.esIdValido(branchId)) {
      return;
    }

    this.sedes.delete(branchId);
    await this.invocarSiConectado('LeaveBranch', branchId);
  }

  async unirFila(branchId: number, queueId: number): Promise<void> {
    if (!this.esIdValido(branchId) || !this.esIdValido(queueId)) {
      return;
    }

    this.filas.set(this.llaveFila(branchId, queueId), { branchId, queueId });
    await this.invocar('JoinQueue', branchId, queueId);
  }

  async salirFila(branchId: number, queueId: number): Promise<void> {
    if (!this.esIdValido(branchId) || !this.esIdValido(queueId)) {
      return;
    }

    this.filas.delete(this.llaveFila(branchId, queueId));
    await this.invocarSiConectado('LeaveQueue', branchId, queueId);
  }

  async unirPantallaPublica(branchId: number, displayId: number): Promise<void> {
    if (!this.esIdValido(branchId) || !this.esIdValido(displayId)) {
      return;
    }

    this.pantallasPublicas.set(this.llavePantallaPublica(branchId, displayId), { branchId, displayId });
    await this.invocarPantallaPublica('JoinPublicDisplay', branchId, displayId);
  }

  async salirPantallaPublica(branchId: number, displayId: number): Promise<void> {
    if (!this.esIdValido(branchId) || !this.esIdValido(displayId)) {
      return;
    }

    this.pantallasPublicas.delete(this.llavePantallaPublica(branchId, displayId));
    await this.invocarPantallaPublicaSiConectado('LeavePublicDisplay', branchId, displayId);
  }

  private crearConexion(): void {
    this.hub = new HubConnectionBuilder()
      .withUrl(environment.realtimeHubURL, {
        accessTokenFactory: () => this.seguridadService.obtenerToken() ?? ''
      })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();

    this.hub.on(eventosTurnosRealtime.ticketIssued, evento => {
      this.ticketIssuedSubject.next(evento as TicketIssuedRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.ticketUpdated, evento => {
      this.ticketUpdatedSubject.next(evento as TicketUpdatedRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.ticketCalled, evento => {
      this.ticketCalledSubject.next(evento as TicketCalledRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.ticketTransferred, evento => {
      this.ticketTransferredSubject.next(evento as TicketTransferredRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.publicDisplayTicketCalled, evento => {
      this.publicDisplayTicketCalledSubject.next(evento as TicketCalledRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.counterSessionOpened, evento => {
      this.counterSessionOpenedSubject.next(evento as CounterSessionOpenedRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.counterSessionClosed, evento => {
      this.counterSessionClosedSubject.next(evento as CounterSessionClosedRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.counterSessionPaused, evento => {
      this.counterSessionPausedSubject.next(evento as CounterSessionPausedRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.counterSessionResumed, evento => {
      this.counterSessionResumedSubject.next(evento as CounterSessionResumedRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.queuePaused, evento => {
      this.queuePausedSubject.next(evento as QueuePausedRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.queueResumed, evento => {
      this.queueResumedSubject.next(evento as QueueResumedRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.deviceOnline, evento => {
      this.deviceOnlineSubject.next(evento as DeviceStatusRealtimeDTO);
    });
    this.hub.on(eventosTurnosRealtime.deviceOffline, evento => {
      this.deviceOfflineSubject.next(evento as DeviceStatusRealtimeDTO);
    });

    this.hub.onreconnecting(error => {
      this.conectado.set(false);
      this.reconectando.set(true);
      this.errorConexion.set(error ? this.normalizarError(error) : null);
      this.registrarEventoRealtime('SIGNALR_RECONNECTING', 'WARNING', 'USER_REALTIME', error);
    });

    this.hub.onreconnected(() => {
      this.conectado.set(true);
      this.reconectando.set(false);
      this.errorConexion.set(null);
      void this.reenviarSuscripciones();
    });

    this.hub.onclose(error => {
      this.conectado.set(false);
      this.reconectando.set(false);
      this.iniciando = undefined;
      this.errorConexion.set(error ? this.normalizarError(error) : null);
      if (error) {
        this.registrarEventoRealtime('SIGNALR_CLOSED', 'ERROR', 'USER_REALTIME', error);
      }
    });
  }

  private crearConexionPantallaPublica(token: string): void {
    this.tokenPantallaPublicaActual = token;
    this.hubPantallaPublica = new HubConnectionBuilder()
      .withUrl(environment.realtimeHubURL, {
        accessTokenFactory: () => this.deviceAuthService.obtenerTokenPantallaPublica() ?? ''
      })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();

    this.hubPantallaPublica.on(eventosTurnosRealtime.publicDisplayTicketCalled, evento => {
      this.publicDisplayTicketCalledSubject.next(evento as TicketCalledRealtimeDTO);
    });

    this.hubPantallaPublica.onreconnecting(error => {
      this.conectado.set(false);
      this.reconectando.set(true);
      this.errorConexion.set(error ? this.normalizarError(error) : null);
      this.registrarEventoRealtime('SIGNALR_RECONNECTING', 'WARNING', 'PUBLIC_DISPLAY_REALTIME', error, true);
    });

    this.hubPantallaPublica.onreconnected(() => {
      this.conectado.set(true);
      this.reconectando.set(false);
      this.errorConexion.set(null);
      void this.reenviarSuscripcionesPantallaPublica();
    });

    this.hubPantallaPublica.onclose(error => {
      this.conectado.set(false);
      this.reconectando.set(false);
      this.iniciandoPantallaPublica = undefined;
      this.errorConexion.set(error ? this.normalizarError(error) : null);
      if (error) {
        this.registrarEventoRealtime('SIGNALR_CLOSED', 'ERROR', 'PUBLIC_DISPLAY_REALTIME', error, true);
      }
    });
  }

  private async reenviarSuscripciones(): Promise<void> {
    for (const branchId of this.sedes) {
      await this.invocarSiConectado('JoinBranch', branchId);
    }

    for (const fila of this.filas.values()) {
      await this.invocarSiConectado('JoinQueue', fila.branchId, fila.queueId);
    }
  }

  private async reenviarSuscripcionesPantallaPublica(): Promise<void> {
    for (const pantalla of this.pantallasPublicas.values()) {
      await this.invocarPantallaPublicaSiConectado('JoinPublicDisplay', pantalla.branchId, pantalla.displayId);
    }
  }

  private async invocar(metodo: string, ...args: unknown[]): Promise<void> {
    try {
      await this.iniciar();
      await this.invocarSiConectado(metodo, ...args);
    } catch (error) {
      this.registrarEventoRealtime('SIGNALR_SUBSCRIPTION_ERROR', 'ERROR', metodo, error);
      throw error;
    }
  }

  private async invocarSiConectado(metodo: string, ...args: unknown[]): Promise<void> {
    if (!this.hub || this.hub.state !== HubConnectionState.Connected) {
      return;
    }

    await this.hub.invoke(metodo, ...args);
  }

  private async iniciarPantallaPublica(): Promise<void> {
    const token = this.deviceAuthService.obtenerTokenPantallaPublica();
    if (!token) {
      this.errorConexion.set('No hay token de pantalla publica disponible para realtime.');
      return Promise.reject(new Error('No hay token de pantalla publica disponible para realtime.'));
    }

    if (this.hubPantallaPublica &&
      this.hubPantallaPublica.state !== HubConnectionState.Disconnected &&
      this.tokenPantallaPublicaActual !== token) {
      await this.hubPantallaPublica.stop();
    }

    if (this.hubPantallaPublica?.state === HubConnectionState.Connected) {
      return;
    }

    if (this.iniciandoPantallaPublica) {
      return this.iniciandoPantallaPublica;
    }

    if (!this.hubPantallaPublica || this.hubPantallaPublica.state === HubConnectionState.Disconnected) {
      this.crearConexionPantallaPublica(token);
    }

    const hub = this.hubPantallaPublica;
    if (!hub) {
      return Promise.reject(new Error('No se pudo crear la conexion realtime de pantalla publica.'));
    }

    this.iniciandoPantallaPublica = hub.start()
      .then(() => {
        this.conectado.set(true);
        this.reconectando.set(false);
        this.errorConexion.set(null);
        return this.reenviarSuscripcionesPantallaPublica();
      })
      .catch(error => {
        this.conectado.set(false);
        this.reconectando.set(false);
        this.errorConexion.set(this.normalizarError(error));
        this.registrarEventoRealtime('SIGNALR_START_ERROR', 'ERROR', 'PUBLIC_DISPLAY_REALTIME', error, true);
        throw error;
      })
      .finally(() => {
        this.iniciandoPantallaPublica = undefined;
      });

    return this.iniciandoPantallaPublica;
  }

  private async invocarPantallaPublica(metodo: string, ...args: unknown[]): Promise<void> {
    try {
      await this.iniciarPantallaPublica();
      await this.invocarPantallaPublicaSiConectado(metodo, ...args);
    } catch (error) {
      this.registrarEventoRealtime('SIGNALR_SUBSCRIPTION_ERROR', 'ERROR', metodo, error, true);
      throw error;
    }
  }

  private async invocarPantallaPublicaSiConectado(metodo: string, ...args: unknown[]): Promise<void> {
    if (!this.hubPantallaPublica || this.hubPantallaPublica.state !== HubConnectionState.Connected) {
      return;
    }

    await this.hubPantallaPublica.invoke(metodo, ...args);
  }

  private llaveFila(branchId: number, queueId: number): string {
    return `${branchId}:${queueId}`;
  }

  private llavePantallaPublica(branchId: number, displayId: number): string {
    return `${branchId}:${displayId}`;
  }

  private esIdValido(valor: number): boolean {
    return Number.isFinite(valor) && valor > 0;
  }

  private normalizarError(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    return 'No se pudo conectar con realtime.';
  }

  private registrarEventoRealtime(
    eventType: string,
    severity: 'WARNING' | 'ERROR',
    area: string,
    error: unknown,
    usarDispositivoPantalla = false
  ): void {
    const pantalla = usarDispositivoPantalla ? this.deviceAuthService.pantallaPublicaActual() : null;
    const token = pantalla ? this.deviceAuthService.obtenerTokenPantallaPublica() : null;

    this.operacionService.registrarEventoOperacional({
      eventType,
      severity,
      branchId: pantalla?.branchId ?? null,
      deviceType: pantalla ? 'PUBLIC_DISPLAY' : null,
      deviceId: pantalla?.deviceId ?? null,
      area,
      message: this.normalizarError(error),
      details: error instanceof Error ? error.stack ?? error.message : String(error ?? '')
    }, token).subscribe({ error: () => undefined });
  }
}
