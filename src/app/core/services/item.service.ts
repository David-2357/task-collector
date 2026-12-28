import { inject, Injectable } from '@angular/core';
import { ItemInventory } from '@core/models/item.model';
import { ItemRepository } from '@core/repositories/item.repository';
import { getShinyPrice } from '@core/utils/shiny.util';

/**
 * Servicio de dominio compartido para consultar y operar sobre el inventario de ítems del jugador.
 */
@Injectable({
  providedIn: 'root',
})
export class ItemService {
  private itemRepository = inject(ItemRepository);

  async getInventoryItemsPaginated(
    page: number = 1,
    pageSize: number = 20,
  ): Promise<ItemInventory[]> {
    return await this.itemRepository.getInventoryItemsPaginated(pageSize, (page - 1) * pageSize);
  }

  async getAllInventoryItems(): Promise<ItemInventory[]> {
    return await this.itemRepository.getAllInventoryItems();
  }

  async sellItem(itemId: number, isShiny: boolean): Promise<number> {
    const item = await this.itemRepository.getInventoryItemByIdAndShiny(itemId, isShiny);

    if (!item || item.quantity <= 0) {
      throw new Error('El ítem no está disponible en el inventario');
    }

    const sellPrice = item.isShiny ? getShinyPrice(item.sellPrice) : item.sellPrice;

    await this.itemRepository.sellItem(itemId, isShiny, sellPrice);
    await this.itemRepository.removeZeroQuantityItemsFromInventory();

    const updatedItem = await this.itemRepository.getInventoryItemByIdAndShiny(itemId, isShiny);
    return updatedItem?.quantity || 0;
  }
}
