import { Injectable, inject } from '@angular/core';
import { RegisterOperationalEventRequest } from './operacion';
import { OperacionService } from './operacion.service';

@Injectable({ providedIn: 'root' })
export class DeviceOfflineEventsService {
  private operacionService = inject(OperacionService);
  private readonly maxEventosPendientes = 30;

  registrar(
    storageKey: string,
    request: RegisterOperationalEventRequest,
    token: string | null
  ): void {
    if (!token || this.navegadorOffline()) {
      this.encolar(storageKey, request);
      return;
    }

    this.operacionService.registrarEventoOperacional(request, token).subscribe({
      error: () => this.encolar(storageKey, request)
    });
  }

  enviarPendientes(storageKey: string, token: string | null): void {
    if (!token || this.navegadorOffline()) {
      return;
    }

    const pendientes = this.leer(storageKey);
    if (pendientes.length === 0) {
      return;
    }

    localStorage.removeItem(storageKey);
    pendientes.forEach(evento => {
      this.operacionService.registrarEventoOperacional(evento, token).subscribe({
        error: () => this.encolar(storageKey, evento)
      });
    });
  }

  private encolar(storageKey: string, request: RegisterOperationalEventRequest): void {
    const pendientes = this.leer(storageKey);
    const ultimo = pendientes.at(-1);
    if (ultimo && this.esMismoEvento(ultimo, request)) {
      return;
    }

    pendientes.push(request);
    localStorage.setItem(storageKey, JSON.stringify(pendientes.slice(-this.maxEventosPendientes)));
  }

  private leer(storageKey: string): RegisterOperationalEventRequest[] {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return [];
    }

    try {
      const eventos = JSON.parse(raw) as RegisterOperationalEventRequest[];
      return Array.isArray(eventos) ? eventos : [];
    } catch {
      localStorage.removeItem(storageKey);
      return [];
    }
  }

  private navegadorOffline(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  private esMismoEvento(
    anterior: RegisterOperationalEventRequest,
    actual: RegisterOperationalEventRequest
  ): boolean {
    return anterior.eventType === actual.eventType &&
      anterior.area === actual.area &&
      anterior.deviceType === actual.deviceType &&
      anterior.deviceId === actual.deviceId &&
      anterior.branchId === actual.branchId;
  }
}
