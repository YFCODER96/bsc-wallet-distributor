import { ethers } from "ethers";
import { initWeb3, createAccountFromPrivateKey } from "../wallet.js";
import fs from "fs";
import path from "path";

async function testGasPrice() {
  console.log("🧪 开始测试 BSC Gas 费用...\n");

  // 初始化连接
  const provider = initWeb3();

  try {
    // 1. 获取当前网络的 gas price
    const currentGasPrice = await provider.getFeeData();
    console.log("📊 当前网络 Gas 信息:");
    console.log(`   Gas Price: ${ethers.formatUnits(currentGasPrice.gasPrice || 0n, "gwei")} gwei`);
    console.log(`   Max Fee: ${currentGasPrice.maxFeePerGas ? ethers.formatUnits(currentGasPrice.maxFeePerGas, "gwei") + " gwei" : "N/A"}`);
    console.log(`   Max Priority Fee: ${currentGasPrice.maxPriorityFeePerGas ? ethers.formatUnits(currentGasPrice.maxPriorityFeePerGas, "gwei") + " gwei" : "N/A"}\n`);

    // 2. 计算不同 gas price 下的费用
    const gasLimit = 21000; // 标准转账
    console.log("💰 不同 Gas Price 下的费用对比 (Gas Limit: 21000):");
    
    const gasPrices = [0.1, 0.5, 1, 2, 3, 5, 10];
    for (const gwei of gasPrices) {
      const gasFee = gasLimit * parseFloat(ethers.formatUnits(ethers.parseUnits(gwei.toString(), "gwei"), "ether"));
      console.log(`   ${gwei.toString().padEnd(4)} gwei: ${gasFee.toFixed(8)} BNB`);
    }

    // 3. 当前网络推荐的费用
    if (currentGasPrice.gasPrice) {
      const recommendedFee = gasLimit * parseFloat(ethers.formatEther(currentGasPrice.gasPrice));
      console.log(`\n✅ 网络推荐费用: ${recommendedFee.toFixed(8)} BNB`);
    }

    // 4. 读取测试钱包（如果有的话）
    const rawKeyPath = path.join(process.cwd(), "data", "raw-privatekey.txt");
    if (fs.existsSync(rawKeyPath)) {
      const keys = fs.readFileSync(rawKeyPath, "utf-8")
        .split("\n")
        .map(line => line.trim())
        .filter(line => line.length > 0 && !line.startsWith("#"));

      if (keys.length > 0) {
        console.log("\n\n🔍 检查第一个源钱包余额:");
        const account = createAccountFromPrivateKey(keys[0]);
        const balance = await provider.getBalance(account.address);
        console.log(`   地址: ${account.address}`);
        console.log(`   余额: ${ethers.formatEther(balance)} BNB`);

        // 5. 估算一笔小额转账的实际费用
        const testAmount = ethers.parseEther("0.0001");
        const wallet = new ethers.Wallet(account.privateKey, provider);
        
        try {
          // 创建一个测试交易（不发送）
          const testTx = {
            to: account.address, // 转给自己
            value: testAmount,
            gasLimit: gasLimit,
          };

          const estimatedGas = await wallet.estimateGas(testTx);
          console.log(`\n📦 转账 0.0001 BNB 的 Gas 估算:`);
          console.log(`   估算 Gas Limit: ${estimatedGas.toString()}`);
          
          if (currentGasPrice.gasPrice) {
            const estimatedFee = estimatedGas * currentGasPrice.gasPrice;
            console.log(`   估算费用: ${ethers.formatEther(estimatedFee)} BNB`);
            console.log(`   总成本: ${ethers.formatEther(testAmount + estimatedFee)} BNB`);
          }
        } catch (error: any) {
          console.log(`\n⚠️  无法估算 gas (余额可能不足或其他原因): ${error.message}`);
        }
      }
    }

    console.log("\n\n💡 建议:");
    console.log("   1. BSC 网络当前 gas price 非常低");
    console.log("   2. 不手动设置 gasPrice，让网络自动选择最优价格");
    console.log("   3. 标准转账只需约 0.000001 - 0.000005 BNB 的 gas 费用");
    console.log("   4. 中间钱包预留 0.000005 - 0.00001 BNB 即可");

  } catch (error: any) {
    console.error("❌ 测试失败:", error.message);
  }
}

// 运行测试
testGasPrice().catch(console.error);
