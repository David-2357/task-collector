# Capa `core/` (`src/app/core/`)

Contiene la infraestructura global, modelos de dominio, acceso a datos, servicios compartidos y utilidades puras de la aplicación.

## Estructura y responsabilidades

| Subdirectorio | Sufijo de archivo | Responsabilidad |
| --- | --- | --- |
| `consts/` | `*.const.ts` | Constantes inmutables y mapas de configuración de dominio/UI (`rarity`, `shiny`). Sin lógica ni estado mutable. |
| `models/` | `*.model.ts` | Interfaces, tipos y enums puros del dominio (`Task`, `Category`, `Item`, `Collection`). Sin dependencias de Angular ni de repositorios. |
| `types/` | `*.types.ts` | Tipos transversales de infraestructura/UI no ligados a una entidad concreta (`AppColors`, `Migration`, `AppError`). |
| `repositories/` | `*.repository.ts` | Acceso y persistencia en SQLite exclusivamente. Consultas SQL, transacciones y mapeo SQL → modelo TS mediante helpers privados. Sin reglas de negocio de UI ni toasts. |
| `services/` | `*.service.ts` | Lógica de dominio compartida y servicios globales singleton (`providedIn: 'root'`): bootstrap, BD, audio, errores, loading, recompensas, ítems, colecciones, recurrencia de tareas. |
| `utils/` | `*.util.ts` | Funciones auxiliares reutilizables y modulares (fechas, validadores, cálculo de recompensas, `AsyncActionGuard`, `safeDismissModal`, `soft-delete`, bloqueo de scroll). |

## Convenciones de imports y barrel files

Cada subdirectorio expone un barrel file (`index.ts`) para simplificar imports cuando se consumen varios símbolos de la misma categoría:

```ts
import { Collection, ItemInventory } from '@core/models';
import { CollectionService, ItemService } from '@core/services';
import { AsyncActionGuard, safeDismissModal } from '@core/utils';
```

> **Regla anti-ciclos:** dentro de `core/`, preferir imports directos al archivo concreto (p. ej. `@core/models/item.model`) cuando un módulo de `core/` depende de otro, para evitar dependencias circulares a través de los barrels.

## Patrones transversales destacados

- **Cierre seguro de modales:** usar `safeDismissModal(this.modal, { onFallback: () => this.closed.emit() })` desde `@core/utils/ionic-modal.util`.
- **Concurrencia en acciones UI async:** usar `AsyncActionGuard` desde `@core/utils/async-action-guard.util`.
- **Borrado lógico (soft delete):** usar `SOFT_DELETE_SET` y `sqlNotDeleted()` desde `@core/utils/soft-delete.util` para la tabla `task`.
- **Loading y errores globales:** usar `LoadingService` y `ErrorService` desde `@core/services`.
