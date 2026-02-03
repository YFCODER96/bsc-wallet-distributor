import fs from 'fs';
import { initWeb3, getBalance, createAccountFromPrivateKey } from './wallet.js';
import { config } from './config.js';

// 读取私钥文件
function readPrivateKeys(filePath: string): string[] {
  if (!fs.existsSync(filePath)) {
    console.log(`⚠️  文件不存在: ${filePath}`);
    return [];
  }
  
  const content = fs.readFileSync(filePath, 'utf-8');
  const keys = content
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0 && !line.startsWith('#'));
  
  return keys;
}

async function checkBalances(): Promise<void> {
  console.log('🔍 检查钱包余额\n');
  
  initWeb3();
  
  // 检查源钱包
  console.log('📋 源钱包余额:');
  console.log('='.repeat(80));
  const rawKeys = readPrivateKeys(config.rawPrivateKeyPath);
  let totalRaw = 0;
  
  for (let i = 0; i < rawKeys.length; i++) {
    const account = createAccountFromPrivateKey(rawKeys[i]);
    const balance = parseFloat(await getBalance(account.address));
    totalRaw += balance;
    console.log(`${i + 1}. ${account.address}: ${balance.toFixed(6)} BNB`);
  }
  
  console.log('='.repeat(80));
  console.log(`💰 源钱包总额: ${totalRaw.toFixed(6)} BNB\n`);
  
  // 检查目标钱包
  console.log('📋 目标钱包余额:');
  console.log('='.repeat(80));
  const targetKeys = readPrivateKeys(config.targetPrivateKeyPath);
  let totalTarget = 0;
  let needTransferCount = 0;
  
  for (let i = 0; i < targetKeys.length; i++) {
    const account = createAccountFromPrivateKey(targetKeys[i]);
    const balance = parseFloat(await getBalance(account.address));
    totalTarget += balance;
    
    const needTransfer = balance < config.minAmountPerWallet;
    const status = needTransfer ? '❌ 需要转账' : '✅ 余额充足';
    
    if (needTransfer) needTransferCount++;
    
    console.log(`${i + 1}. ${account.address}: ${balance.toFixed(6)} BNB ${status}`);
  }
  
  console.log('='.repeat(80));
  console.log(`💰 目标钱包总额: ${totalTarget.toFixed(6)} BNB`);
  console.log(`📊 需要转账: ${needTransferCount}/${targetKeys.length}\n`);
  
  // 总计
  console.log('📊 总览:');
  console.log(`   源钱包: ${rawKeys.length} 个，总额 ${totalRaw.toFixed(6)} BNB`);
  console.log(`   目标钱包: ${targetKeys.length} 个，总额 ${totalTarget.toFixed(6)} BNB`);
  console.log(`   合计: ${(totalRaw + totalTarget).toFixed(6)} BNB`);
  console.log(`   最低金额要求: ${config.minAmountPerWallet} BNB`);
}

checkBalances().catch(console.error);
