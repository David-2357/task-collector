import { inject, Injectable } from '@angular/core';
import { Collection, EligibleCollection } from '@core/models/collection.model';
import { CollectionRepository } from '@core/repositories/collection.repository';

/**
 * Servicio de dominio compartido para consultar colecciones y gestionar depósitos/devoluciones de ítems.
 */
@Injectable({
  providedIn: 'root',
})
export class CollectionService {
  private collectionRepository = inject(CollectionRepository);

  async getOwnedCollections(): Promise<Collection[]> {
    const [ownedIds, allCollections] = await Promise.all([
      this.collectionRepository.getPlayerCollections(),
      this.collectionRepository.getAllCollections(),
    ]);

    const ownedSet = new Set(ownedIds);
    return allCollections.filter((c) => ownedSet.has(c.id));
  }

  async getCollectionById(id: number): Promise<Collection | null> {
    return this.collectionRepository.getCollectionById(id);
  }

  async getEligibleCollectionsForItem(
    itemId: number,
    isShiny: boolean,
  ): Promise<EligibleCollection[]> {
    return this.collectionRepository.getEligibleCollectionsForItem(itemId, isShiny);
  }

  async returnItemToInventory(
    collectionId: number,
    itemId: number,
    slotIsShiny: boolean,
    depositedIsShiny: boolean,
  ): Promise<void> {
    await this.collectionRepository.removePlayerCollectionItem(
      collectionId,
      itemId,
      slotIsShiny,
      depositedIsShiny,
    );
  }

  async depositItemToCollection(
    collectionId: number,
    itemId: number,
    slotIsShiny: boolean,
    depositedIsShiny: boolean,
  ): Promise<void> {
    await this.collectionRepository.addPlayerCollectionItem(
      collectionId,
      itemId,
      slotIsShiny,
      depositedIsShiny,
    );
  }

  async checkCompletion(collectionId: number): Promise<boolean> {
    return this.collectionRepository.isCollectionCompleted(collectionId);
  }
}
