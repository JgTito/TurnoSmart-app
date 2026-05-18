export const PARAMETRO_INSTALACION_DISPOSITIVO = 'ts-install';

export type TipoDispositivoInstalacion = 'TOTEM' | 'PUBLIC_DISPLAY';

export interface CredencialesInstalacionDispositivo {
  deviceType: TipoDispositivoInstalacion | null;
  code: string;
  secret: string;
  route: string | null;
}

export interface PayloadInstalacionDispositivo {
  deviceType: TipoDispositivoInstalacion | string;
  branchId: number;
  deviceId: number;
  code: string;
  secret: string;
  route: string;
}

export function crearPayloadInstalacionDispositivo(payload: PayloadInstalacionDispositivo): string {
  return [
    'TSI1',
    encodeURIComponent(payload.deviceType),
    payload.branchId,
    payload.deviceId,
    encodeURIComponent(payload.code),
    encodeURIComponent(payload.secret),
    encodeURIComponent(payload.route)
  ].join('|');
}

export function crearUrlInstalacionDispositivo(urlInstalacion: string, payload: string): string {
  try {
    const url = new URL(urlInstalacion, globalThis.location?.origin ?? 'http://localhost');
    url.hash = `${PARAMETRO_INSTALACION_DISPOSITIVO}=${encodeURIComponent(payload)}`;
    return url.toString();
  } catch {
    return `${urlInstalacion}#${PARAMETRO_INSTALACION_DISPOSITIVO}=${encodeURIComponent(payload)}`;
  }
}

export function leerCredencialesInstalacionActual(): CredencialesInstalacionDispositivo | null {
  const href = globalThis.location?.href;
  return href ? leerCredencialesInstalacionDispositivo(href) : null;
}

export function leerCredencialesInstalacionDispositivo(texto: string): CredencialesInstalacionDispositivo | null {
  const valor = texto.trim();
  if (!valor) {
    return null;
  }

  return leerDesdeUrl(valor) ??
    leerDesdeJson(valor) ??
    leerDesdePayloadQr(valor) ??
    leerDesdeParametros(valor);
}

export function tipoDispositivoCoincide(
  credenciales: CredencialesInstalacionDispositivo,
  tipoEsperado: TipoDispositivoInstalacion
): boolean {
  return !credenciales.deviceType || credenciales.deviceType === tipoEsperado;
}

function leerDesdeUrl(valor: string): CredencialesInstalacionDispositivo | null {
  if (!valor.includes('://') && !valor.startsWith('/') && !valor.includes('#') && !valor.includes('?')) {
    return null;
  }

  try {
    const url = new URL(valor, globalThis.location?.origin ?? 'http://localhost');
    const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const parametrosHash = new URLSearchParams(hash);
    const payloadHash = parametrosHash.get(PARAMETRO_INSTALACION_DISPOSITIVO);
    if (payloadHash) {
      return leerCredencialesInstalacionDispositivo(payloadHash);
    }

    const payloadQuery = url.searchParams.get(PARAMETRO_INSTALACION_DISPOSITIVO);
    if (payloadQuery) {
      return leerCredencialesInstalacionDispositivo(payloadQuery);
    }

    const desdeParametros = leerDesdeUrlSearchParams(url.searchParams);
    return desdeParametros ? { ...desdeParametros, route: desdeParametros.route ?? url.pathname } : null;
  } catch {
    return null;
  }
}

function leerDesdeJson(valor: string): CredencialesInstalacionDispositivo | null {
  if (!valor.startsWith('{')) {
    return null;
  }

  try {
    const paquete = JSON.parse(valor) as Record<string, unknown>;
    const qrPayload = leerString(paquete, 'qrPayload', 'payloadQr', 'payload');
    if (qrPayload) {
      const desdeQr = leerDesdePayloadQr(qrPayload);
      if (desdeQr) {
        return desdeQr;
      }
    }

    const qrUrl = leerString(paquete, 'qrUrl', 'urlQr');
    if (qrUrl) {
      const desdeQrUrl = leerDesdeUrl(qrUrl);
      if (desdeQrUrl) {
        return desdeQrUrl;
      }
    }

    return normalizarCredenciales({
      deviceType: normalizarTipoDispositivo(leerString(paquete, 'tipo', 'deviceType', 'type')),
      code: leerString(paquete, 'codigo', 'code', 'deviceCode'),
      secret: leerString(paquete, 'secreto', 'secret', 'deviceSecret'),
      route: leerString(paquete, 'ruta', 'route', 'urlInstalacion')
    });
  } catch {
    return null;
  }
}

function leerDesdePayloadQr(valor: string): CredencialesInstalacionDispositivo | null {
  const partes = valor.trim().split('|');
  if (partes[0] !== 'TSI1' || partes.length < 6) {
    return null;
  }

  return normalizarCredenciales({
    deviceType: normalizarTipoDispositivo(decodificar(partes[1])),
    code: decodificar(partes[4]),
    secret: decodificar(partes[5]),
    route: partes[6] ? decodificar(partes[6]) : null
  });
}

function leerDesdeParametros(valor: string): CredencialesInstalacionDispositivo | null {
  if (!valor.includes('=')) {
    return null;
  }

  try {
    return leerDesdeUrlSearchParams(new URLSearchParams(valor));
  } catch {
    return null;
  }
}

function leerDesdeUrlSearchParams(parametros: URLSearchParams): CredencialesInstalacionDispositivo | null {
  const payload = parametros.get(PARAMETRO_INSTALACION_DISPOSITIVO) ?? parametros.get('payload');
  if (payload) {
    return leerCredencialesInstalacionDispositivo(payload);
  }

  return normalizarCredenciales({
    deviceType: normalizarTipoDispositivo(parametros.get('tipo') ?? parametros.get('deviceType') ?? parametros.get('type')),
    code: parametros.get('codigo') ?? parametros.get('code'),
    secret: parametros.get('secreto') ?? parametros.get('secret') ?? parametros.get('deviceSecret'),
    route: parametros.get('ruta') ?? parametros.get('route')
  });
}

function normalizarCredenciales(datos: {
  deviceType: TipoDispositivoInstalacion | null;
  code: string | null;
  secret: string | null;
  route: string | null;
}): CredencialesInstalacionDispositivo | null {
  const code = datos.code?.trim();
  const secret = datos.secret?.trim();
  if (!code || !secret) {
    return null;
  }

  return {
    deviceType: datos.deviceType,
    code,
    secret,
    route: datos.route?.trim() || null
  };
}

function normalizarTipoDispositivo(valor: string | null): TipoDispositivoInstalacion | null {
  const texto = valor?.trim().toUpperCase();
  if (!texto) {
    return null;
  }

  if (texto.includes('PUBLIC') || texto.includes('PANTALLA') || texto.includes('DISPLAY')) {
    return 'PUBLIC_DISPLAY';
  }

  if (texto.includes('TOTEM') || texto.includes('TÓTEM')) {
    return 'TOTEM';
  }

  return null;
}

function leerString(objeto: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const valor = objeto[key];
    if (typeof valor === 'string' && valor.trim()) {
      return valor.trim();
    }
  }

  return null;
}

function decodificar(valor: string | undefined): string | null {
  if (!valor) {
    return null;
  }

  try {
    return decodeURIComponent(valor);
  } catch {
    return valor;
  }
}
