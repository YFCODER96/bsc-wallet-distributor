import { runDistribution } from "./distributor.js";
import { validateConfig } from "./config.js";
import { closeDatabase } from "./database.js";

async function main(): Promise<void> {
  try {
    // 验证配置
    validateConfig();

    // 执行分配
    await runDistribution();

    console.log("\n✨ 所有操作完成！");
  } catch (error: any) {
    console.error("\n💥 程序错误:", error.message);
    console.error(error.stack);
    process.exit(1);
  } finally {
    // 关闭数据库连接
    closeDatabase();
  }
}

main();
