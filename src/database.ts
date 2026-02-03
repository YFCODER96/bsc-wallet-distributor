import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";
import fs from "fs";
import path from "path";
import type { Stats, IntermediateWallet } from "./types.js";

let db: DatabaseSync | null = null;

// 初始化数据库
export function initDatabase(): DatabaseSync {
  // 确保data目录存在
  const dbDir = path.dirname(config.dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  db = new DatabaseSync(config.dbPath);

  // 创建中间钱包表
  db.exec(`
    CREATE TABLE IF NOT EXISTS intermediate_wallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      private_key TEXT NOT NULL UNIQUE,
      address TEXT NOT NULL UNIQUE,
      source_address TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      used BOOLEAN DEFAULT 0
    )
  `);

  // 创建交易记录表
  db.exec(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_address TEXT NOT NULL,
      to_address TEXT NOT NULL,
      amount TEXT NOT NULL,
      tx_hash TEXT,
      tx_type TEXT NOT NULL,
      gas_price TEXT,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      confirmed_at DATETIME
    )
  `);

  // 创建分配计划表
  db.exec(`
    CREATE TABLE IF NOT EXISTS distribution_plan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_address TEXT NOT NULL,
      intermediate_address TEXT,
      target_address TEXT NOT NULL,
      planned_amount TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at DATETIME
    )
  `);

  console.log("✅ 数据库初始化成功");
  return db;
}

// 保存中间钱包
export function saveIntermediateWallet(
  privateKey: string,
  address: string,
  sourceAddress: string,
): boolean {
  if (!db) throw new Error("数据库未初始化");

  const stmt = db.prepare(`
    INSERT INTO intermediate_wallets (private_key, address, source_address)
    VALUES (?, ?, ?)
  `);

  try {
    stmt.run(privateKey, address, sourceAddress);
    return true;
  } catch (error: any) {
    if (error.message.includes("UNIQUE")) {
      console.log(`⚠️  中间钱包已存在: ${address}`);
      return false;
    }
    throw error;
  }
}

// 获取所有中间钱包
export function getIntermediateWallets(
  sourceAddress: string | null = null,
): IntermediateWallet[] {
  if (!db) throw new Error("数据库未初始化");

  let query = "SELECT * FROM intermediate_wallets";
  const stmt = db.prepare(query);
  if (sourceAddress) {
    query += " WHERE source_address = ?";
    const stmtWithFilter = db.prepare(query);
    return stmtWithFilter.all(sourceAddress) as unknown as IntermediateWallet[];
  }
  return stmt.all() as unknown as IntermediateWallet[];
}

// 标记中间钱包为已使用
export function markWalletAsUsed(address: string): void {
  if (!db) throw new Error("数据库未初始化");

  const stmt = db.prepare(
    "UPDATE intermediate_wallets SET used = 1 WHERE address = ?",
  );
  stmt.run(address);
}

// 保存交易记录
export function saveTransaction(
  fromAddress: string,
  toAddress: string,
  amount: string,
  txType: string,
  gasPrice: string | null = null,
  txHash: string | null = null,
): number {
  if (!db) throw new Error("数据库未初始化");

  const stmt = db.prepare(`
    INSERT INTO transactions (from_address, to_address, amount, tx_type, gas_price, tx_hash)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  stmt.run(fromAddress, toAddress, amount, txType, gasPrice, txHash);
  return db.prepare("SELECT last_insert_rowid()").get()![
    "last_insert_rowid()"
  ] as number;
}

// 更新交易状态
export function updateTransactionStatus(
  id: number,
  status: string,
  txHash: string | null = null,
): void {
  if (!db) throw new Error("数据库未初始化");

  let query =
    "UPDATE transactions SET status = ?, confirmed_at = CURRENT_TIMESTAMP";
  const params: any[] = [status];

  if (txHash) {
    query += ", tx_hash = ?";
    params.push(txHash);
  }

  query += " WHERE id = ?";
  params.push(id);

  const stmt = db.prepare(query);
  stmt.run(...params);
}

// 保存分配计划
export function saveDistributionPlan(
  sourceAddress: string,
  targetAddress: string,
  plannedAmount: string,
  intermediateAddress: string | null = null,
): number {
  if (!db) throw new Error("数据库未初始化");

  const stmt = db.prepare(`
    INSERT INTO distribution_plan (source_address, intermediate_address, target_address, planned_amount)
    VALUES (?, ?, ?, ?)
  `);

  stmt.run(sourceAddress, intermediateAddress, targetAddress, plannedAmount);
  return db.prepare("SELECT last_insert_rowid()").get()![
    "last_insert_rowid()"
  ] as number;
}

// 更新分配计划状态
export function updateDistributionStatus(id: number, status: string): void {
  if (!db) throw new Error("数据库未初始化");

  const stmt = db.prepare(`
    UPDATE distribution_plan SET status = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?
  `);
  stmt.run(status, id);
}

// 获取统计信息
export function getStats(): Stats {
  if (!db) throw new Error("数据库未初始化");

  const totalTx = db
    .prepare("SELECT COUNT(*) as count FROM transactions")
    .get() as { count: number };
  const successTx = db
    .prepare(
      'SELECT COUNT(*) as count FROM transactions WHERE status = \'success\'',
    )
    .get() as { count: number };
  const totalIntermediate = db
    .prepare("SELECT COUNT(*) as count FROM intermediate_wallets")
    .get() as { count: number };
  const usedIntermediate = db
    .prepare(
      "SELECT COUNT(*) as count FROM intermediate_wallets WHERE used = 1",
    )
    .get() as { count: number };

  return {
    totalTransactions: totalTx.count,
    successfulTransactions: successTx.count,
    totalIntermediateWallets: totalIntermediate.count,
    usedIntermediateWallets: usedIntermediate.count,
  };
}

// 关闭数据库
export function closeDatabase(): void {
  if (db) {
    db.close();
    console.log("✅ 数据库已关闭");
  }
}

export { db };
