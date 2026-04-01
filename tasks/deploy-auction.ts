import { task } from "hardhat/config";
import { HardhatRuntimeEnvironment } from "hardhat/types";
import { cofhejs, Encryptable } from "cofhejs/node";
import { saveDeployment } from "./utils";

task("deploy-auction", "在 Sepolia 部署机密拍卖合约")
  .setAction(async (_, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre;
    const [signer] = await ethers.getSigners();

    console.log("------------------------------------------");
    console.log(`网络: ${network.name}`);
    console.log(`账户: ${signer.address}`);
    console.log("------------------------------------------");

    console.log("正在初始化 CoFHE 网络环境 (底线公钥拉取)...");
    
    // 终极修复：使用 initializeWithEthers 专门处理 Ethers 原生 Provider 对象
    const initResult = await cofhejs.initializeWithEthers({
      ethersProvider: signer.provider,
      ethersSigner: signer,
      generatePermit: false, // 我们这里只用来加密部署参数，不需要访问权限卡！
      environment: "TESTNET" 
    });

    if (!initResult.success) {
      throw new Error(`CoFHE 初始化失败: ${initResult.error?.message || "未知原因"}`);
    }

    const biddingTime = 600;
    const startingPrice = 100;
    const reservePricePlain = 200n;

    console.log(`正在加密秘密底价: ${reservePricePlain}n ...`);

    // 此时 cofhejs 内部状态已安全拿到公钥
    const result = await cofhejs.encrypt([Encryptable.uint32(reservePricePlain)]);
    
    // 修改为对应 Result 类型的判断方式
    if (!result.success) {
       throw new Error(`加密核心数据失败，原因: ${result.error?.message || "未知"}`);
    }
    
    const encryptedReserve = result.data[0];

    // 3. 部署合约
    console.log("正在准备和构建部署交易...");
    const AuctionFactory = await ethers.getContractFactory("BlindAuction");
    
    const auction = await AuctionFactory.connect(signer).deploy(
      biddingTime,
      startingPrice,
      encryptedReserve
    );

    console.log("正在等待区块同步完成，请耐心等待...");
    await auction.waitForDeployment();
    
    const address = await auction.getAddress();
    console.log("\n✅ 部署成功！");
    console.log("合约地址:", address);

    // 4. 调用官方 utils 保存部署记录
    saveDeployment(network.name, "BlindAuction", address);

    return address;
  });