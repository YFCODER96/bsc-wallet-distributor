import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import type { Config } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '..', '.env') });

export const config: Config = {
  // RPC配置
  rpcUrl: process.env.BSC_RPC_URL || 'https://bsc-dataseed1.binance.org',
  
  // 金额配置
  minAmountPerWallet: parseFloat(process.env.MIN_AMOUNT_PER_WALLET || '0.0001'),
  minMultiplier: parseFloat(process.env.MIN_MULTIPLIER || '1.1'),
  maxMultiplier: parseFloat(process.env.MAX_MULTIPLIER || '1.3'),
  reserveBnb: parseFloat(process.env.RESERVE_BNB || '0.000005'),
  
  // 延迟配置
  minDelay: parseInt(process.env.MIN_DELAY || '10') * 1000,
  maxDelay: parseInt(process.env.MAX_DELAY || '30') * 1000,
  
  // Gas配置 - BSC网络gas price极低，0.1 gwei即可快速确认
  gasLimit: parseInt(process.env.GAS_LIMIT || '21000'),
  minGasPrice: process.env.MIN_GAS_PRICE || '0.1',
  maxGasPrice: process.env.MAX_GAS_PRICE || '0.2',
  
  // 功能开关
  useIntermediate: process.env.USE_INTERMEDIATE === 'true',
  
  // 文件路径
  dbPath: process.env.DB_PATH || './data/transactions.db',
  rawPrivateKeyPath: './data/raw-privatekey.txt',
  targetPrivateKeyPath: './data/target-privatekey.txt',
};

// 验证配置
export function validateConfig(): boolean {
  const errors: string[] = [];
  
  if (!config.rpcUrl) errors.push('BSC_RPC_URL未设置');
  if (config.minAmountPerWallet <= 0) errors.push('MIN_AMOUNT_PER_WALLET必须大于0');
  if (config.minMultiplier >= config.maxMultiplier) errors.push('MIN_MULTIPLIER必须小于MAX_MULTIPLIER');
  if (config.minDelay >= config.maxDelay) errors.push('MIN_DELAY必须小于MAX_DELAY');
  
  if (errors.length > 0) {
    throw new Error('配置错误:\n' + errors.join('\n'));
  }
  
  return true;
}
