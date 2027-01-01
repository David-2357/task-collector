import { inject, Injectable } from '@angular/core';
import { SQLiteDBConnection } from '@capacitor-community/sqlite';
import { DatabaseService } from '@core/services/database.service';
import { Collection, CollectionItem, EligibleCollection } from '@core/models/collection.model';
import { Rarity } from '@core/models/item.model';

const COLLECTION_ITEMS_SELECT_SQL = `
  SELECT
    ci.collection_id,
    ci.is_shiny AS slot_is_shiny,
    i.id, i.name, i.description, i.rarity, i.image_name, i.sell_price,
    pci.deposited_is_shiny,
    EXISTS(
      SELECT 1 FROM inventory inv
      WHERE inv.item_id = ci.item_id
        AND inv.quantity > 0
        AND inv.is_shiny = 0
    ) AS owned_normal,
    EXISTS(
      SELECT 1 FROM inventory inv
      WHERE inv.item_id = ci.item_id
        AND inv.quantity > 0
        AND inv.is_shiny = 1
    ) AS owned_shiny
  FROM collection_item ci
  JOIN item i ON ci.item_id = i.id
  LEFT JOIN player_collection_item pci
    ON pci.collection_id = ci.collection_id
    AND pci.item_id = ci.item_id
    AND pci.slot_is_shiny = ci.is_shiny
`;

@Injectable({
  providedIn: 'root',
})
export class CollectionRepository {
  private databaseService = inject(DatabaseService);

  /**
   * Obtiene todas las colecciones junto con sus ítems enriquecidos con el estado del jugador.
   *
   * Flujo SQL → Modelo TS:
   * 1. Consulta las filas de `collection` (`queryCollections`).
   * 2. Consulta todos los slots de `collection_item` unidos a `item`, `player_collection_item`
   *    e indicadores de propiedad en `inventory` (`queryCollectionItems`).
   * 3. Agrupa y mapea los ítems por `collection_id` (`groupItemsByCollectionId`).
   * 4. Combina cada colección con su lista de `CollectionItem` (`formatDBRowToCollection`).
   */
  async getAllCollections(): Promise<Collection[]> {
    return await this.databaseService.withConn(async (conn) => {
      const collectionsRaw = await this.queryCollections(conn);
      const allItemsRaw = await this.queryCollectionItems(conn);
      const itemsByCollection = this.groupItemsByCollectionId(allItemsRaw);

      return collectionsRaw.map((row) =>
        this.formatDBRowToCollection(row, itemsByCollection.get(row.id) || []),
      );
    });
  }

  /**
   * Obtiene una colección por su ID con todos sus ítems enriquecidos.
   *
   * Flujo SQL → Modelo TS:
   * 1. Consulta la colección por ID; devuelve `null` si no existe.
   * 2. Consulta sus slots mediante `queryCollectionItems(conn, collectionId)`.
   * 3. Mapea cada fila con `mapRowToCollectionItem` y construye el modelo `Collection`.
   */
  async getCollectionById(collectionId: number): Promise<Collection | null> {
    return await this.databaseService.withConn(async (conn) => {
      const collRes = await conn.query('SELECT * FROM collection WHERE id = ?', [collectionId]);
      const collectionRow = collRes.values?.[0];
      if (!collectionRow) return null;

      const itemsRaw = await this.queryCollectionItems(conn, collectionId);
      const items = itemsRaw.map((row) => this.mapRowToCollectionItem(row));

      return this.formatDBRowToCollection(collectionRow, items);
    });
  }

  /** Obtiene los IDs de las colecciones que el jugador ya ha comprado. */
  async getPlayerCollections(): Promise<number[]> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query('SELECT collection_id FROM player_collection');
      return (res.values || []).map((row: any) => row.collection_id);
    });
  }

  /** Registra la compra de una colección por parte del jugador. */
  async purchaseCollection(collectionId: number): Promise<void> {
    await this.databaseService.withConn(async (conn) => {
      await conn.run('INSERT INTO player_collection (collection_id, purchased_at) VALUES (?, ?)', [
        collectionId,
        new Date().toISOString(),
      ]);
    });
  }

  /**
   * Devuelve las colecciones propias donde el ítem puede ser depositado:
   * - Si el slot requiere shiny (`ci.is_shiny = 1`), el ítem DEBE ser shiny.
   * - Si el slot NO requiere shiny (`ci.is_shiny = 0`), el ítem PUEDE ser normal o shiny.
   */
  async getEligibleCollectionsForItem(
    itemId: number,
    isShiny: boolean,
  ): Promise<EligibleCollection[]> {
    return await this.databaseService.withConn(async (conn) => {
      const isShinyInt = isShiny ? 1 : 0;
      const res = await conn.query(
        `SELECT c.id, c.name, c.badge_image_name, ci.is_shiny AS slot_is_shiny
         FROM collection c
         JOIN player_collection pc ON pc.collection_id = c.id
         JOIN collection_item ci ON ci.collection_id = c.id
           AND ci.item_id = ?
           AND (ci.is_shiny = ? OR ? = 1)
         LEFT JOIN player_collection_item pci
           ON pci.collection_id = c.id
           AND pci.item_id = ?
           AND pci.slot_is_shiny = ci.is_shiny
         WHERE pci.collection_id IS NULL`,
        [itemId, isShinyInt, isShinyInt, itemId],
      );
      return (res.values || []).map((row: any) => ({
        id: row.id,
        name: row.name,
        badgeImageName: row.badge_image_name,
        slotIsShiny: row.slot_is_shiny === 1,
      }));
    });
  }

  /** Añade un objeto a la colección y descuenta una unidad del inventario de forma atómica. */
  async addPlayerCollectionItem(
    collectionId: number,
    itemId: number,
    slotIsShiny: boolean,
    depositedIsShiny: boolean,
  ): Promise<void> {
    const depositedShinyInt = depositedIsShiny ? 1 : 0;

    await this.databaseService.withConn(async (conn) => {
      const stockRes = await conn.query(
        'SELECT quantity FROM inventory WHERE item_id = ? AND is_shiny = ?',
        [itemId, depositedShinyInt],
      );
      const quantity = Number(stockRes.values?.[0]?.quantity ?? 0);
      if (quantity <= 0) {
        throw new Error('No tienes este objeto disponible en el inventario');
      }

      const set = [
        {
          statement:
            'INSERT INTO player_collection_item (collection_id, item_id, slot_is_shiny, deposited_is_shiny) VALUES (?, ?, ?, ?)',
          values: [collectionId, itemId, slotIsShiny ? 1 : 0, depositedShinyInt],
        },
        {
          statement:
            'UPDATE inventory SET quantity = quantity - 1 WHERE item_id = ? AND is_shiny = ?',
          values: [itemId, depositedShinyInt],
        },
        {
          statement: 'DELETE FROM inventory WHERE item_id = ? AND is_shiny = ? AND quantity <= 0',
          values: [itemId, depositedShinyInt],
        },
      ];

      await conn.executeSet(set, true);
    });
  }

  /** Quita un objeto de la colección y lo devuelve al inventario de forma atómica. */
  async removePlayerCollectionItem(
    collectionId: number,
    itemId: number,
    slotIsShiny: boolean,
    depositedIsShiny: boolean,
  ): Promise<void> {
    await this.databaseService.withConn(async (conn) => {
      // Comprobamos primero si existe la fila para compatibilidad con versiones antiguas de SQLite
      const existing = await conn.query(
        'SELECT quantity FROM inventory WHERE item_id = ? AND is_shiny = ?',
        [itemId, depositedIsShiny ? 1 : 0],
      );

      const inventoryStmt =
        existing.values && existing.values.length > 0
          ? {
              statement:
                'UPDATE inventory SET quantity = quantity + 1 WHERE item_id = ? AND is_shiny = ?',
              values: [itemId, depositedIsShiny ? 1 : 0],
            }
          : {
              statement: 'INSERT INTO inventory (item_id, quantity, is_shiny) VALUES (?, 1, ?)',
              values: [itemId, depositedIsShiny ? 1 : 0],
            };

      const set = [
        {
          statement:
            'DELETE FROM player_collection_item WHERE collection_id = ? AND item_id = ? AND slot_is_shiny = ?',
          values: [collectionId, itemId, slotIsShiny ? 1 : 0],
        },
        inventoryStmt,
      ];

      await conn.executeSet(set, true);
    });
  }

  /** Compra una colección descontando el coste en gemas de `player_state` de forma atómica. */
  async buyCollectionUsingGems(collectionId: number, price: number): Promise<void> {
    await this.databaseService.withConn(async (conn) => {
      const checkRes = await conn.query('SELECT coins FROM player_state WHERE id = 1');
      const coins = checkRes.values?.[0]?.coins ?? 0;

      if (coins < price) {
        throw new Error('Not enough coins to buy collection');
      }

      const set = [
        {
          statement: 'UPDATE player_state SET coins = coins - ? WHERE id = 1',
          values: [price],
        },
        {
          statement: 'INSERT INTO player_collection (collection_id, purchased_at) VALUES (?, ?)',
          values: [collectionId, new Date().toISOString()],
        },
      ];

      await conn.executeSet(set, true);
    });
  }

  /** Devuelve `true` si todos los slots de la colección han sido depositados. */
  async isCollectionCompleted(collectionId: number): Promise<boolean> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(
        `
        SELECT
          (SELECT COUNT(*) FROM collection_item WHERE collection_id = ?) as total,
          (SELECT COUNT(*) FROM player_collection_item WHERE collection_id = ?) as deposited
      `,
        [collectionId, collectionId],
      );

      const row = res.values?.[0];
      if (!row) return false;
      return row.total > 0 && row.total === row.deposited;
    });
  }

  // =========================================================================
  // HELPERS PRIVADOS DE CONSULTA Y MAPEO (SQL → MODELO TS)
  // =========================================================================

  private async queryCollections(conn: SQLiteDBConnection): Promise<any[]> {
    const res = await conn.query('SELECT * FROM collection');
    return res.values || [];
  }

  private async queryCollectionItems(
    conn: SQLiteDBConnection,
    collectionId?: number,
  ): Promise<any[]> {
    if (collectionId !== undefined) {
      const res = await conn.query(`${COLLECTION_ITEMS_SELECT_SQL} WHERE ci.collection_id = ?`, [
        collectionId,
      ]);
      return res.values || [];
    }

    const res = await conn.query(COLLECTION_ITEMS_SELECT_SQL);
    return res.values || [];
  }

  private groupItemsByCollectionId(rows: any[]): Map<number, CollectionItem[]> {
    const itemsByCollection = new Map<number, CollectionItem[]>();

    for (const row of rows) {
      const list = itemsByCollection.get(row.collection_id) ?? [];
      list.push(this.mapRowToCollectionItem(row));
      itemsByCollection.set(row.collection_id, list);
    }

    return itemsByCollection;
  }

  private mapRowToCollectionItem(row: any): CollectionItem {
    const item: CollectionItem = {
      id: row.id,
      name: row.name,
      description: row.description,
      rarity: row.rarity as Rarity,
      imageName: row.image_name,
      sellPrice: row.sell_price,
      isShiny: row.slot_is_shiny === 1,
      ownedNormal: row.owned_normal === 1,
      ownedShiny: row.owned_shiny === 1,
    };

    if (row.deposited_is_shiny !== null && row.deposited_is_shiny !== undefined) {
      item.deposited = { isShiny: row.deposited_is_shiny === 1 };
    } else {
      item.ownedEligible = item.isShiny ? item.ownedShiny : item.ownedNormal || item.ownedShiny;
    }

    return item;
  }

  private formatDBRowToCollection(row: any, items: CollectionItem[]): Collection {
    return {
      id: row.id,
      name: row.name,
      price: row.price,
      badgeImageName: row.badge_image_name,
      items,
    };
  }
}
