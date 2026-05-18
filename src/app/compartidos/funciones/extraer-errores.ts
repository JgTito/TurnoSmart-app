export function extraerErrores(error: unknown): string[] {
  const respuesta = error as { error?: unknown; message?: string; status?: number };

  if (Array.isArray(respuesta.error)) {
    return respuesta.error.map(item => String(item));
  }

  if (typeof respuesta.error === 'string') {
    return [respuesta.error];
  }

  if (esValidationProblemDetails(respuesta.error)) {
    const mensajes = Object.entries(respuesta.error.errors)
      .flatMap(([campo, errores]) => errores.map(mensaje => campo ? `${campo}: ${mensaje}` : mensaje));

    return mensajes.length > 0 ? mensajes : [respuesta.error.title ?? 'Solicitud invalida.'];
  }

  if (esProblemDetails(respuesta.error)) {
    return [respuesta.error.detail ?? respuesta.error.title ?? 'Solicitud invalida.'];
  }

  if (respuesta.status === 0) {
    return ['No pudimos conectar con la API. Revisa que el backend este disponible e intenta nuevamente.'];
  }

  if (respuesta.status === 401) {
    return ['Correo o contrasena invalidos.'];
  }

  if (respuesta.status === 403) {
    return ['No tienes permisos para realizar esta accion.'];
  }

  if (respuesta.status === 404) {
    return ['No encontramos el recurso solicitado.'];
  }

  if (respuesta.status && respuesta.status >= 500) {
    return ['Ocurrio un problema en el servidor. Intenta nuevamente en unos minutos.'];
  }

  return [respuesta.message ?? 'Ocurrio un error inesperado.'];
}

function esValidationProblemDetails(value: unknown): value is { title?: string; errors: Record<string, string[]> } {
  return typeof value === 'object' &&
    value !== null &&
    'errors' in value &&
    typeof (value as { errors?: unknown }).errors === 'object';
}

function esProblemDetails(value: unknown): value is { title?: string; detail?: string } {
  return typeof value === 'object' &&
    value !== null &&
    ('detail' in value || 'title' in value);
}
