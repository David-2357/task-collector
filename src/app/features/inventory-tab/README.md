# Feature: `inventory-tab`

Estantería del inventario del jugador para inspeccionar, vender o depositar ítems en colecciones.

## Alcance
- **Rutas:** `inventory-tab.routes.ts` (cargada con lazy loading bajo `/tabs/inventory`).
- **Componentes internos:**
  - `InventoryTabComponent` — organiza los ítems en estanterías y sincroniza gemas.
  - `components/shelf/` — fila visual de estantería.
  - `components/inventory-item-modal/` — modal de detalle, venta y depósito en colecciones elegibles.
- **Servicios compartidos usados (`@core/services`):** `ItemService`, `CollectionService`, `PlayerStateService`, `LoadingService`, `ErrorService`.

## Reglas de aislamiento
- No importar archivos de otras carpetas bajo `src/app/features/`.
- La lógica de inventario/colecciones reutilizada por otras features reside en `@core/services`.
