# Feature: `tabs`

Contenedor principal de navegación por pestañas (shell de navegación de la app).

## Alcance
- **Rutas:** `tabs.routes.ts` — define `/tabs` y carga por lazy loading las features `home-tab`, `collection-tab`, `inventory-tab` y `shop-tab`.
- **Componente:** `TabsPage` — barra de pestañas inferior y botón flotante de creación de tareas / ajustes.

## Reglas de aislamiento
- Solo referencia a las features hijas a través de sus archivos `*.routes.ts` con `loadChildren`.
- No contiene lógica de dominio propia de las pestañas.
