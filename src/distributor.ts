import fs from "fs";
import { config } from "./config.js";
import {
  initWeb3,
  getBalance,
  sendBNB,
  sleep,
  getRandomDelay,
  createAccountFromPrivateKey,
  generateRandomWallet,
} from "./wallet.js";
import {
  initDatabase,
  saveIntermediateWallet,
  saveTransaction,
  updateTransactionStatus,
  saveDistributionPlan,
  updateDistributionStatus,
  getStats,
} from "./database.js";
import type { SourceBalance, TargetWallet, Distribution } from "./types.js";

// 读取私钥文件
function readPrivateKeys(filePath: string): string[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`文件不存在: ${filePath}`);
  }

  const content = fs.readFileSync(filePath, "utf-8");
  const keys = content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  return keys;
}

// 计算随机金额
function getRandomAmount(minAmount: number): number {
  const multiplier =
    config.minMultiplier +
    Math.random() * (config.maxMultiplier - config.minMultiplier);
  return minAmount * multiplier;
}

// 计算分配方案
async function calculateDistribution(
  rawPrivateKeys: string[],
  targetPrivateKeys: string[],
): Promise<Distribution[]> {
  console.log("\n📊 开始计算分配方案...");

  const distributions: Distribution[] = [];
  const targetCount = targetPrivateKeys.length;

  // 首先检查目标钱包余额，过滤掉余额已足够的钱包
  console.log("\n🔍 检查目标钱包余额...");
  const needTransferTargets: TargetWallet[] = [];
  let skippedCount = 0;

  for (let i = 0; i < targetPrivateKeys.length; i++) {
    const targetAccount = createAccountFromPrivateKey(targetPrivateKeys[i]);
    const balance = parseFloat(await getBalance(targetAccount.address));

    if (balance >= config.minAmountPerWallet) {
      console.log(
        `⏭️  跳过 #${i + 1}: ${targetAccount.address} (余额: ${balance.toFixed(6)} BNB >= ${config.minAmountPerWallet} BNB)`,
      );
      skippedCount++;
    } else {
      console.log(
        `✅ 需要转账 #${i + 1}: ${targetAccount.address} (余额: ${balance.toFixed(6)} BNB < ${config.minAmountPerWallet} BNB)`,
      );
      needTransferTargets.push({
        privateKey: targetPrivateKeys[i],
        account: targetAccount,
        currentBalance: balance,
      });
    }
  }

  console.log(
    `\n📊 统计: 总计 ${targetCount} 个目标钱包, 跳过 ${skippedCount} 个, 需要转账 ${needTransferTargets.length} 个`,
  );

  if (needTransferTargets.length === 0) {
    console.log("✅ 所有目标钱包余额已足够，无需转账！");
    return [];
  }

  // 计算总可用余额
  let totalAvailable = 0;
  const sourceBalances: SourceBalance[] = [];

  for (const privateKey of rawPrivateKeys) {
    const account = createAccountFromPrivateKey(privateKey);
    const balance = parseFloat(await getBalance(account.address));
    
    // 原始钱包可用余额 = 总余额（扣除少量gas费用即可）
    // 每笔交易的gas费用约 0.000002 - 0.00001 BNB，预留一笔交易的gas
    const gasReserve = 0.00001;
    const available = Math.max(0, balance - gasReserve);

    sourceBalances.push({
      privateKey,
      address: account.address,
      balance,
      available,
    });

    totalAvailable += available;

    console.log(`💰 源钱包: ${account.address}`);
    console.log(`   余额: ${balance.toFixed(6)} BNB`);
    console.log(`   可用: ${available.toFixed(6)} BNB`);
  }

  console.log(`\n💎 总可用余额: ${totalAvailable.toFixed(6)} BNB`);
  console.log(`🎯 需要转账数: ${needTransferTargets.length}`);

  // 计算每个目标地址需要的金额
  const minRequired = config.minAmountPerWallet * needTransferTargets.length;
  const maxRequired =
    config.minAmountPerWallet *
    config.maxMultiplier *
    needTransferTargets.length;

  console.log(`📦 最低需要: ${minRequired.toFixed(6)} BNB`);
  console.log(`📦 最大需要: ${maxRequired.toFixed(6)} BNB`);

  if (totalAvailable < minRequired) {
    throw new Error(
      `余额不足！可用: ${totalAvailable.toFixed(6)} BNB, 需要: ${minRequired.toFixed(6)} BNB`,
    );
  }

  // 为每个目标地址分配随机金额
  let remainingBalance = totalAvailable;
  let sourceIndex = 0;

  for (let i = 0; i < needTransferTargets.length; i++) {
    const target = needTransferTargets[i];

    // 计算该目标地址应得的金额
    let amount: number;
    if (i === needTransferTargets.length - 1) {
      // 最后一个地址获得剩余所有金额（确保不少于最低金额）
      amount = Math.max(config.minAmountPerWallet, remainingBalance);
    } else {
      // 随机金额（确保剩余足够分配给后续地址）
      const remaining = needTransferTargets.length - i - 1;
      const maxCanAllocate =
        remainingBalance - config.minAmountPerWallet * remaining;
      const randomAmount = getRandomAmount(config.minAmountPerWallet);
      amount = Math.min(randomAmount, maxCanAllocate);
    }

    // 找到有足够余额的源钱包
    let foundSource = false;
    while (sourceIndex < sourceBalances.length) {
      if (sourceBalances[sourceIndex].available >= amount) {
        foundSource = true;
        break;
      }
      sourceIndex++;
    }

    // 如果没找到，尝试从头开始找，并调整金额为可用的最大金额
    if (!foundSource) {
      sourceIndex = 0;
      while (sourceIndex < sourceBalances.length) {
        if (sourceBalances[sourceIndex].available >= config.minAmountPerWallet) {
          amount = Math.min(amount, sourceBalances[sourceIndex].available);
          foundSource = true;
          break;
        }
        sourceIndex++;
      }
    }

    if (!foundSource) {
      throw new Error(`源钱包余额分配失败: 无法为第 ${i + 1} 个目标地址找到足够余额的源钱包`);
    }

    const source = sourceBalances[sourceIndex];
    source.available -= amount;
    remainingBalance -= amount;

    distributions.push({
      sourcePrivateKey: source.privateKey,
      sourceAddress: source.address,
      targetPrivateKey: target.privateKey,
      targetAddress: target.account.address,
      amount: amount.toFixed(6),
    });

    console.log(`\n✅ 分配 #${i + 1}:`);
    console.log(`   源: ${source.address}`);
    console.log(`   目标: ${target.account.address}`);
    console.log(`   金额: ${amount.toFixed(6)} BNB`);
  }

  return distributions;
}

// 执行分配（使用中间钱包）
async function executeDistributionWithIntermediate(
  distribution: Distribution,
): Promise<boolean> {
  console.log(
    `\n🔄 处理分配: ${distribution.sourceAddress} -> ${distribution.targetAddress}`,
  );

  // 生成中间钱包
  const intermediateWallet = generateRandomWallet();
  console.log(`🔑 生成中间钱包: ${intermediateWallet.address}`);

  // 保存中间钱包到数据库
  saveIntermediateWallet(
    intermediateWallet.privateKey,
    intermediateWallet.address,
    distribution.sourceAddress,
  );

  // 保存分配计划
  const planId = saveDistributionPlan(
    distribution.sourceAddress,
    distribution.targetAddress,
    distribution.amount,
    intermediateWallet.address,
  );

  try {
    // 第一步：源钱包 -> 中间钱包
    console.log(`\n📤 步骤1: 转账到中间钱包...`);
    const txId1 = saveTransaction(
      distribution.sourceAddress,
      intermediateWallet.address,
      distribution.amount,
      "source_to_intermediate",
    );

    const result1 = await sendBNB(
      distribution.sourcePrivateKey,
      intermediateWallet.address,
      distribution.amount,
    );

    if (!result1.success) {
      updateTransactionStatus(txId1, "failed");
      throw new Error(`转账失败: ${result1.error}`);
    }

    console.log(`✅ 交易成功: ${result1.txHash}`);
    updateTransactionStatus(txId1, "success", result1.txHash);

    // 随机延迟
    const delay1 = getRandomDelay();
    console.log(`⏳ 等待 ${(delay1 / 1000).toFixed(1)} 秒...`);
    await sleep(delay1);

    // 第二步：中间钱包 -> 目标钱包（转账全部余额，gas费用会自动扣除）
    console.log(`\n📤 步骤2: 转账到目标钱包...`);

    // 获取中间钱包实际余额
    await sleep(3000); // 等待3秒确保余额更新
    const intermediateBalance = parseFloat(
      await getBalance(intermediateWallet.address),
    );
    
    // 计算实际可转账金额：余额 - gas费用
    // 让网络自动选择 gas price，预留极小的 gas 费用即可
    // 实际 gas 费用应该在 0.000001 - 0.000005 BNB 之间
    const estimatedGas = 0.000005;
    const finalAmount = Math.max(0, intermediateBalance - estimatedGas).toFixed(6);

    console.log(`💰 中间钱包余额: ${intermediateBalance.toFixed(6)} BNB`);
    console.log(`📦 实际转账: ${finalAmount} BNB (预留 gas ${estimatedGas} BNB)`);

    const txId2 = saveTransaction(
      intermediateWallet.address,
      distribution.targetAddress,
      finalAmount,
      "intermediate_to_target",
    );

    const result2 = await sendBNB(
      intermediateWallet.privateKey,
      distribution.targetAddress,
      finalAmount,
    );

    if (!result2.success) {
      updateTransactionStatus(txId2, "failed");
      throw new Error(`转账失败: ${result2.error}`);
    }

    console.log(`✅ 交易成功: ${result2.txHash}`);
    updateTransactionStatus(txId2, "success", result2.txHash);
    updateDistributionStatus(planId, "completed");

    // 最后的随机延迟
    const delay2 = getRandomDelay();
    console.log(`⏳ 等待 ${(delay2 / 1000).toFixed(1)} 秒...`);
    await sleep(delay2);

    return true;
  } catch (error: any) {
    console.error(`❌ 分配失败:`, error.message);
    updateDistributionStatus(planId, "failed");
    return false;
  }
}

// 执行分配（直接转账）
async function executeDistributionDirect(
  distribution: Distribution,
): Promise<boolean> {
  console.log(
    `\n🔄 直接转账: ${distribution.sourceAddress} -> ${distribution.targetAddress}`,
  );

  const planId = saveDistributionPlan(
    distribution.sourceAddress,
    distribution.targetAddress,
    distribution.amount,
  );

  try {
    const txId = saveTransaction(
      distribution.sourceAddress,
      distribution.targetAddress,
      distribution.amount,
      "direct",
    );

    const result = await sendBNB(
      distribution.sourcePrivateKey,
      distribution.targetAddress,
      distribution.amount,
    );

    if (!result.success) {
      updateTransactionStatus(txId, "failed");
      updateDistributionStatus(planId, "failed");
      throw new Error(`转账失败: ${result.error}`);
    }

    console.log(`✅ 交易成功: ${result.txHash}`);
    updateTransactionStatus(txId, "success", result.txHash);
    updateDistributionStatus(planId, "completed");

    const delay = getRandomDelay();
    console.log(`⏳ 等待 ${(delay / 1000).toFixed(1)} 秒...`);
    await sleep(delay);

    return true;
  } catch (error: any) {
    console.error(`❌ 转账失败:`, error.message);
    return false;
  }
}

// 主函数
export async function runDistribution(): Promise<void> {
  console.log("🚀 BNB资金分散工具启动\n");

  // 初始化
  initWeb3();
  initDatabase();

  try {
    // 读取私钥
    console.log("📖 读取私钥文件...");
    const rawPrivateKeys = readPrivateKeys(config.rawPrivateKeyPath);
    const targetPrivateKeys = readPrivateKeys(config.targetPrivateKeyPath);

    console.log(`✅ 源钱包数: ${rawPrivateKeys.length}`);
    console.log(`✅ 目标钱包数: ${targetPrivateKeys.length}`);

    if (rawPrivateKeys.length === 0 || targetPrivateKeys.length === 0) {
      throw new Error("私钥文件为空，请添加私钥");
    }

    // 计算分配方案（会自动过滤余额足够的目标钱包）
    const distributions = await calculateDistribution(
      rawPrivateKeys,
      targetPrivateKeys,
    );

    if (distributions.length === 0) {
      console.log("\n✨ 所有目标钱包余额已足够，无需执行转账！");
      return;
    }

    console.log("\n" + "=".repeat(60));
    console.log("开始执行转账...");
    console.log("=".repeat(60));

    // 执行转账
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < distributions.length; i++) {
      console.log(`\n【${i + 1}/${distributions.length}】`);

      let success: boolean;
      if (config.useIntermediate) {
        success = await executeDistributionWithIntermediate(distributions[i]);
      } else {
        success = await executeDistributionDirect(distributions[i]);
      }

      if (success) {
        successCount++;
      } else {
        failCount++;
      }
    }

    // 显示统计
    console.log("\n" + "=".repeat(60));
    console.log("📊 执行完成统计:");
    console.log("=".repeat(60));
    console.log(`✅ 成功: ${successCount}`);
    console.log(`❌ 失败: ${failCount}`);
    console.log(
      `📈 成功率: ${((successCount / distributions.length) * 100).toFixed(2)}%`,
    );

    const stats = getStats();
    console.log(`\n💾 数据库统计:`);
    console.log(`   总交易数: ${stats.totalTransactions}`);
    console.log(`   成功交易: ${stats.successfulTransactions}`);
    console.log(`   中间钱包: ${stats.totalIntermediateWallets}`);
  } catch (error: any) {
    console.error("\n❌ 执行失败:", error.message);
    throw error;
  }
}
