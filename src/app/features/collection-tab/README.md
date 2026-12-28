# Feature: `collection-tab`

Visualización de las colecciones adquiridas por el jugador y gestión de los ítems depositados en cada hueco.

## Alcance
- **Rutas:** `collection-tab.routes.ts` (cargada con lazy loading bajo `/tabs/collection`).
- **Componentes internos:**
  - `CollectionTabComponent` — listado de colecciones propias y manejo de acciones de depósito/devolución.
  - `components/collection-card/` — tarjeta de colección con sus huecos.
  - `components/collection-item-modal/` — modal de detalle y devolución de un ítem al inventario.
- **Interfaces internas:**
  - `interfaces/collection.interface.ts` — eventos de interacción específicos de la UI de colecciones.
- **Servicios compartidos usados (`@core/services`):** `CollectionService`, `AudioService`, `ToastService`, `LoadingService`, `ErrorService`.

## Reglas de aislamiento
- No importar archivos de otras carpetas bajo `src/app/features/`.
- Los componentes e interfaces internos son privados de esta feature.
