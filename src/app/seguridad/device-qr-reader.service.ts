import { Injectable } from '@angular/core';

interface BarcodeDetectorResult {
  rawValue: string;
}

interface BarcodeDetectorInstance {
  detect(source: ImageBitmapSource): Promise<BarcodeDetectorResult[]>;
}

interface BarcodeDetectorConstructor {
  new(options?: { formats?: string[] }): BarcodeDetectorInstance;
}

type WindowWithBarcodeDetector = Window & {
  BarcodeDetector?: BarcodeDetectorConstructor;
};

@Injectable({ providedIn: 'root' })
export class DeviceQrReaderService {
  estaSoportado(): boolean {
    return typeof window !== 'undefined' && typeof (window as WindowWithBarcodeDetector).BarcodeDetector === 'function';
  }

  async leerDesdeArchivo(archivo: File): Promise<string | null> {
    if (!this.estaSoportado()) {
      throw new Error('Este navegador no permite leer codigos QR desde la aplicacion.');
    }

    if (!archivo.type.startsWith('image/')) {
      throw new Error('Selecciona una imagen del QR de instalacion.');
    }

    const imagen = await createImageBitmap(archivo);
    try {
      return this.detectar(imagen);
    } finally {
      imagen.close();
    }
  }

  async iniciarCamara(video: HTMLVideoElement): Promise<MediaStream> {
    if (!this.estaSoportado()) {
      throw new Error('Este navegador no permite leer codigos QR desde la camara.');
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este equipo no permite acceder a la camara desde el navegador.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    });

    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    await video.play();
    return stream;
  }

  async leerDesdeVideo(video: HTMLVideoElement): Promise<string | null> {
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      return null;
    }

    return this.detectar(video);
  }

  detenerCamara(stream: MediaStream | null): void {
    stream?.getTracks().forEach(track => track.stop());
  }

  private async detectar(source: ImageBitmapSource): Promise<string | null> {
    const Detector = (window as WindowWithBarcodeDetector).BarcodeDetector;
    if (!Detector) {
      throw new Error('Este navegador no permite leer codigos QR desde la aplicacion.');
    }

    const detector = new Detector({ formats: ['qr_code'] });
    const resultados = await detector.detect(source);
    return resultados.find(resultado => resultado.rawValue.trim())?.rawValue.trim() ?? null;
  }
}
