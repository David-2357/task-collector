import { Item } from '@core/models/item.model';

export interface CollectionItem extends Item {
  isShiny: boolean;
  deposited?: { isShiny: boolean };
  ownedEligible?: boolean;
  ownedNormal?: boolean;
  ownedShiny?: boolean;
}

export interface Collection {
  id: number;
  name: string;
  price: number;
  badgeImageName: string;
  items: CollectionItem[];
}

export interface EligibleCollection {
  id: number;
  name: string;
  badgeImageName: string;
  slotIsShiny: boolean;
}
