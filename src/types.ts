export enum TransactionType {
  INCOME = 'income',
  EXPENSE = 'expense'
}

export enum TransactionAllocation {
  PERSONAL = 'personal',
  LABORAL = 'laboral',
  SPLIT = 'split'
}

export enum Currency {
  VES = 'VES',
  USD = 'USD'
}

export interface Transaction {
  id?: string;
  userId: string;
  amount: number;
  currency?: Currency;
  type: TransactionType;
  allocation: TransactionAllocation;
  category: string;
  date: string;
  description: string;
  createdAt: string;
}

export interface Goal {
  id?: string;
  userId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  currency: Currency;
  deadline?: string;
  createdAt: string;
  isRecurring?: boolean;
}
