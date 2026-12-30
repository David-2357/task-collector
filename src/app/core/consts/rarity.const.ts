import { Rarity } from '@core/models/item.model';

export const rarityNames: Record<Rarity, string> = {
  [Rarity.Common]: 'Común',
  [Rarity.Rare]: 'Raro',
  [Rarity.Epic]: 'Épico',
  [Rarity.Legendary]: 'Legendario',
};

export const rarityBackgroundColors: Record<Rarity, string> = {
  [Rarity.Common]: 'var(--rarity-common-bg)',
  [Rarity.Rare]: 'var(--rarity-rare-bg)',
  [Rarity.Epic]: 'var(--rarity-epic-bg)',
  [Rarity.Legendary]: 'var(--rarity-legendary-bg)',
};

export const rarityTextColors: Record<Rarity, string> = {
  [Rarity.Common]: 'var(--rarity-common-text)',
  [Rarity.Rare]: 'var(--rarity-rare-text)',
  [Rarity.Epic]: 'var(--rarity-epic-text)',
  [Rarity.Legendary]: 'var(--rarity-legendary-text)',
};
