import { Component, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { IonModal } from '@ionic/angular/standalone';
import { BoardComponent } from '@shared/components/board/board.component';
import { ButtonComponent } from '@shared/components/button/button.component';
import { Collection } from '@core/models/collection.model';
import { safeDismissModal } from '@core/utils/ionic-modal.util';

@Component({
  selector: 'app-shop-buy-modal',
  templateUrl: './shop-buy-modal.component.html',
  styleUrls: ['./shop-buy-modal.component.scss'],
  imports: [IonModal, BoardComponent, ButtonComponent],
})
export class ShopBuyModalComponent {
  @ViewChild(IonModal) modal!: IonModal;

  @Input() collection: Collection | null = null;
  @Input() isOpen: boolean = false;
  @Input() isBuying: boolean = false; // Recibimos el estado de carga desde el padre
  @Input() playerCoins: number = 0;

  @Output() dismissed = new EventEmitter<void>();
  @Output() confirmPurchase = new EventEmitter<Collection>();
  @Output() insufficientFunds = new EventEmitter<void>();

  onDismiss() {
    this.dismissed.emit();
  }

  onConfirm() {
    if (!this.collection || this.isBuying) {
      return;
    }

    if (this.playerCoins < this.collection.price) {
      this.insufficientFunds.emit();
      return;
    }

    this.confirmPurchase.emit(this.collection);
  }

  closeModal() {
    void safeDismissModal(this.modal, { onFallback: () => this.dismissed.emit() });
  }
}
