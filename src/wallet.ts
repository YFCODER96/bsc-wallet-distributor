import { ethers } from "ethers";
import { config } from "./config.js";
import { setTimeout } from "node:timers/promises";
import type { TransactionResult, TransactionConfirmation } from "./types.js";

let provider: ethers.JsonRpcProvider | null = null;

// 初始化Provider
export function initWeb3(): ethers.JsonRpcProvider {
  provider = new ethers.JsonRpcProvider(config.rpcUrl);
  console.log("✅ Ethers已连接到BSC网络");
  return provider;
}

// 生成随机Gas Price (返回 bigint)
export function getRandomGasPrice(): bigint {
  const min = parseFloat(config.minGasPrice);
  const max = parseFloat(config.maxGasPrice);
  const random = min + Math.random() * (max - min);
  return ethers.parseUnits(random.toFixed(2), "gwei");
}

// 获取钱包余额
export async function getBalance(address: string): Promise<string> {
  if (!provider) throw new Error("Provider未初始化");
  // await setTimeout(500); // 避免请求过快
  try {
    const balance = await provider.getBalance(address);
    return ethers.formatEther(balance);
  } catch (error: any) {
    console.error(`❌ 获取余额失败 ${address}:`, error.message);
    throw error;
  }
}

// 从私钥创建钱包
export function createAccountFromPrivateKey(privateKey: string) {
  if (!provider) throw new Error("Provider未初始化");

  // 确保私钥格式正确
  const key = privateKey.startsWith("0x") ? privateKey : "0x" + privateKey;
  const wallet = new ethers.Wallet(key, provider);

  return {
    address: wallet.address,
    privateKey: wallet.privateKey,
  };
}

// 生成新的随机钱包
export function generateRandomWallet() {
  const wallet = ethers.Wallet.createRandom();

  return {
    address: wallet.address,
    privateKey: wallet.privateKey,
  };
}

// 发送BNB转账
export async function sendBNB(
  fromPrivateKey: string,
  toAddress: string,
  amount: string,
): Promise<TransactionResult> {
  if (!provider) throw new Error("Provider未初始化");

  try {
    // 确保私钥格式正确
    const key = fromPrivateKey.startsWith("0x")
      ? fromPrivateKey
      : "0x" + fromPrivateKey;
    const wallet = new ethers.Wallet(key, provider);
    const fromAddress = wallet.address;

    // 构建交易 - 不手动设置 gasPrice，让网络自动选择最优价格
    const tx = {
      to: toAddress,
      value: ethers.parseEther(amount),
      gasLimit: config.gasLimit,
      // gasPrice: getRandomGasPrice(), // 注释掉，让网络自动选择
    };

    // 发送交易
    const txResponse = await wallet.sendTransaction(tx);

    // 等待交易被打包
    const receipt = await txResponse.wait();

    if (!receipt) {
      throw new Error("交易收据为空");
    }

    return {
      success: true,
      txHash: receipt.hash,
      from: fromAddress,
      to: toAddress,
      amount: parseFloat(amount),
      gasUsed: receipt.gasUsed,
    };
  } catch (error: any) {
    console.error(`❌ 转账失败:`, error.message);
    return {
      success: false,
      error: error.message,
    };
  }
}

// 等待交易确认
export async function waitForTransaction(
  txHash: string,
  maxWaitTime: number = 60000,
): Promise<TransactionConfirmation> {
  if (!provider) throw new Error("Provider未初始化");

  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitTime) {
    try {
      const receipt = await provider.getTransactionReceipt(txHash);
      if (receipt) {
        return {
          confirmed: true,
          status: receipt.status === 1 ? BigInt(1) : BigInt(0),
          blockNumber: BigInt(receipt.blockNumber),
        };
      }
    } catch (error: any) {
      console.error("查询交易状态失败:", error.message);
    }

    // 等待3秒后重试
    await sleep(3000);
  }

  return { confirmed: false };
}

// 延迟函数
export function sleep(ms: number): Promise<void> {
  return setTimeout(ms);
}

// 获取随机延迟时间
export function getRandomDelay(): number {
  return config.minDelay + Math.random() * (config.maxDelay - config.minDelay);
}

// 计算预计Gas费用
export async function estimateGasCost(): Promise<number> {
  const gasPrice = getRandomGasPrice();
  const gasCost = BigInt(config.gasLimit) * gasPrice;
  return parseFloat(ethers.formatEther(gasCost));
}

export { provider };
