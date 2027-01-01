import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Collection } from '@core/models/collection.model';
import { ButtonComponent } from '@shared/components/button/button.component';

export interface InventoryVariantCount {
  normal: number;
  shiny: number;
}

@Component({
  selector: 'app-shop-card',
  templateUrl: './shop-card.component.html',
  styleUrls: ['./shop-card.component.scss'],
  imports: [ButtonComponent],
})
export class ShopCardComponent {
  @Input({ required: true }) collection!: Collection;
  @Input({ required: true }) playerCoins!: number;
  @Input() inventoryCounts: Record<number, InventoryVariantCount> = {};

  @Output() buyClicked = new EventEmitter<Collection>();

  itemImagePath(imageName: string): string {
    return `/assets/item-images/${imageName}`;
  }

  onBuyClick() {
    this.buyClicked.emit(this.collection);
  }

  getItemCount(itemId: number, isShiny: boolean): number {
    const counts = this.inventoryCounts[itemId];
    if (!counts) return 0;
    return isShiny ? counts.shiny : counts.normal;
  }

  private readonly __getItemCountRef = this.getItemCount;
}
