import { IonModal } from '@ionic/angular/standalone';

/**
 * Opciones para {@link safeDismissModal}.
 */
export interface SafeDismissModalOptions {
  /**
   * Callback de respaldo ejecutado si `modal.dismiss()` no está disponible o falla
   * (por ejemplo, para emitir el evento `closed`/`dismissed` al componente padre).
   */
  onFallback?: () => void;

  /**
   * Retardo en milisegundos antes de ejecutar `onFallback` para reducir parpadeos en la UI.
   * Por defecto: `50`.
   */
  fallbackDelayMs?: number;

  /** Payload opcional pasado a `IonModal.dismiss(data, role)`. */
  data?: unknown;

  /** Rol opcional pasado a `IonModal.dismiss(data, role)`. */
  role?: string;
}

/**
 * Cierra un `IonModal` de forma segura usando su método nativo `dismiss()` para preservar
 * las animaciones de Ionic. Si la referencia al modal no está lista o `dismiss()` lanza
 * una excepción (p. ej. el modal ya se cerró o aún no se montó), ejecuta el callback
 * `onFallback` tras un breve retardo para que el componente padre pueda sincronizar su estado.
 *
 * @param modal - Referencia al `@ViewChild(IonModal)` del componente.
 * @param options - Opciones de cierre y fallback.
 * @returns `true` si `modal.dismiss()` se invocó correctamente; `false` si se recurrió al fallback.
 *
 * @example
 * ```ts
 * async close(): Promise<void> {
 *   await safeDismissModal(this.modal, {
 *     onFallback: () => this.closed.emit(),
 *   });
 * }
 * ```
 */
export async function safeDismissModal(
  modal: IonModal | null | undefined,
  options: SafeDismissModalOptions = {},
): Promise<boolean> {
  const { onFallback, fallbackDelayMs = 50, data, role } = options;

  try {
    if (modal && typeof modal.dismiss === 'function') {
      await modal.dismiss(data, role);
      return true;
    }
  } catch (error) {
    console.warn('safeDismissModal: modal.dismiss() failed', error);
  }

  if (onFallback) {
    setTimeout(() => {
      try {
        onFallback();
      } catch (fallbackError) {
        console.error('safeDismissModal: fallback failed', fallbackError);
      }
    }, fallbackDelayMs);
  }

  return false;
}
