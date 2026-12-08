export type MovementType =
  | 'OPENING_STOCK'
  | 'SALE'
  | 'RETURN'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN';

export interface StockMovement {
  id: string;
  createdAt: string;
  type: MovementType;
  storeId: string;
  variantId: string;
  deltaQty: number;
  reference: string;
  actorRole: Role;
}