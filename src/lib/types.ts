export type Role = 'OWNER_ADMIN' | 'STORE_MANAGER' | 'STORE_STAFF';

export interface Store {
  id: string;
  name: string;
  city: string;
}

export interface Variant {
  id: string;
  sku: string;
  styleName: string;
  category: string;
  color: string;
  size: 'XS' | 'S' | 'M' | 'L' | 'XL' | 'FREE' | string;
  mrp: number;
  hsnCode: string;
  gstPercent: number;
}

export interface InventoryBalance {
  storeId: string;
  variantId: string;
  availableQty: number;
  inTransitQty: number;
}

export interface TransferItem {
  variantId: string;
  sentQty: number;
  receivedQty: number;
  discrepancyNote?: string;
}

export interface TransferChallan {
  id: string;
  challanNo: string;
  fromStoreId: string;
  toStoreId: string;
  status: 'IN_TRANSIT' | 'RECEIVED';
  carrier: string;
  dispatchedAt: string;
  receivedAt?: string | null;
  items: TransferItem[];
}

export interface StockMovement {
  id: string;
  createdAt: string;
  type: 'OPENING_STOCK' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'SALE' | 'RETURN' | 'ADJUSTMENT' | string;
  storeId: string;
  variantId: string;
  deltaQty: number;
  reference: string;
  actorRole: Role;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  transferId?: string | null;
  recipientRole: Role;
  isRead: boolean;
  createdAt: string;
}export type Role = 'OWNER_ADMIN' | 'STORE_MANAGER' | 'STORE_STAFF';
export type AccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED';