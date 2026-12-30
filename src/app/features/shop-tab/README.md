# Feature: `shop-tab`

Tienda de colecciones donde el jugador puede comprar nuevas colecciones con gemas.

## Alcance
- **Rutas:** `shop-tab.routes.ts` (cargada con lazy loading bajo `/tabs/shop`).
- **Componentes internos:**
  - `ShopTabComponent` — catálogo de colecciones no adquiridas y flujo de compra.
  - `components/shop-card/` — tarjeta de colección en venta.
  - `components/shop-buy-modal/` — modal de confirmación de compra.
- **Servicios internos:**
  - `services/shop.service.ts` — consulta de colecciones no compradas y ejecución de compra.
- **Servicios compartidos usados (`@core/services`):** `ItemService`, `PlayerStateService`, `AudioService`, `ToastService`, `LoadingService`, `ErrorService`.

## Reglas de aislamiento
- No importar archivos de otras carpetas bajo `src/app/features/`.
- `ShopService` es privado de esta feature; el inventario se consulta vía `@core/services/item.service`.
