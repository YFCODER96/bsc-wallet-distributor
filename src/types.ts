export interface Config {
  rpcUrl: string;
  minAmountPerWallet: number;
  minMultiplier: number;
  maxMultiplier: number;
  reserveBnb: number;
  minDelay: number;
  maxDelay: number;
  gasLimit: number;
  minGasPrice: string;
  maxGasPrice: string;
  useIntermediate: boolean;
  dbPath: string;
  rawPrivateKeyPath: string;
  targetPrivateKeyPath: string;
}

export interface SourceBalance {
  privateKey: string;
  address: string;
  balance: number;
  available: number;
}

export interface TargetWallet {
  privateKey: string;
  account: {
    address: string;
    privateKey: string;
  };
  currentBalance: number;
}

export interface Distribution {
  sourcePrivateKey: string;
  sourceAddress: string;
  targetPrivateKey: string;
  targetAddress: string;
  amount: string;
}

export interface TransactionResult {
  success: boolean;
  txHash?: string;
  from?: string;
  to?: string;
  amount?: number;
  gasUsed?: bigint;
  error?: string;
}

export interface TransactionConfirmation {
  confirmed: boolean;
  status?: bigint;
  blockNumber?: bigint;
}

export interface Stats {
  totalTransactions: number;
  successfulTransactions: number;
  totalIntermediateWallets: number;
  usedIntermediateWallets: number;
}

export interface IntermediateWallet {
  id: number;
  private_key: string;
  address: string;
  source_address: string;
  created_at: string;
  used: number;
}
