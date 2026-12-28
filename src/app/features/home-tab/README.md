# Feature: `home-tab`

Pantalla principal de gestión de tareas activas del jugador.

## Alcance
- **Rutas:** `home-tab.routes.ts` (cargada con lazy loading bajo `/tabs/home`).
- **Componentes internos:**
  - `HomeTabComponent` — contenedor principal y lista de tareas activas.
  - `components/task/` — tarjeta visual de cada tarea.
  - `components/action-panel/` — acciones sobre la tarea seleccionada (completar, posponer, editar, eliminar).
- **Servicios internos:**
  - `services/task.service.ts` — carga y coordinación de tareas activas para la vista.

## Reglas de aislamiento
- No importar archivos de otras carpetas bajo `src/app/features/`.
- Los recursos compartidos entre pestañas deben vivir en `@core/*` o `@shared/*`.
