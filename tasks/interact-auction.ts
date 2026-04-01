import { task } from 'hardhat/config';
import { HardhatRuntimeEnvironment } from 'hardhat/types';
import { BlindAuction } from '../typechain-types';
import { cofhejs, Encryptable, FheTypes } from 'cofhejs/node';
import { getDeployment } from './utils';

// --------- 任务1：查看拍卖的公开状态 --------- 
task('auction-status', 'Check the current public status of the BlindAuction')
  .setAction(async (_, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre;
    const auctionAddress = getDeployment(network.name, 'BlindAuction');
    if (!auctionAddress) {
        console.error(`未在 ${network.name} 找到 BlindAuction 的部署记录！`);
        return;
    }

    const Auction = await ethers.getContractFactory('BlindAuction');
    const auction = Auction.attach(auctionAddress) as unknown as BlindAuction;

    const endTime = await auction.auctionEndTime();
    const isEnded = await auction.auctionEnded();
    const startPrice = await auction.startingPrice();
    const owner = await auction.owner();

    console.log("=== 拍卖基本状态 ===");
    console.log(`合约地址: ${auctionAddress}`);
    console.log(`发起人 (owner): ${owner}`);
    console.log(`起拍价: ${startPrice}`);
    console.log(`当前时间: ${Math.floor(Date.now() / 1000)}`);
    console.log(`结束时间: ${endTime}`);
    console.log(`是否已结束: ${isEnded}`);
});

// --------- 任务2：作为买家出价 (交互核心) --------- 
task('auction-bid', 'Place a blind bid on the deployed Auction contract')
  .addParam('bid', 'The amount you want to bid (uint32)')
  .addParam('deposit', 'The amount you want to deposit (uint32)')
  .setAction(async (taskArgs, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre;
    const auctionAddress = getDeployment(network.name, 'BlindAuction');
    
    // 1. 准备账户与 FHE 客户端
    const [signer] = await ethers.getSigners();
    console.log(`使用账户: ${signer.address}`);

    // 初始化 CoFHE 网络，用于加密用户本地输入的 bid 和 deposit
    const initResult = await cofhejs.initializeWithEthers({
      ethersProvider: signer.provider,
      ethersSigner: signer,
      generatePermit: false, // 仅出价只需加密，还没到需要凭证解密的时候
      environment: "TESTNET" 
    });
    if (!initResult.success) throw new Error("CoFHE 初始化失败");

    const Auction = await ethers.getContractFactory('BlindAuction');
    const auction = Auction.attach(auctionAddress) as unknown as BlindAuction;

    // 2. 将字符串参数解析为数字
    const bidValue = BigInt(taskArgs.bid);
    const depositValue = BigInt(taskArgs.deposit);

    console.log(`正在加密出价: ${bidValue} 和押金: ${depositValue}...`);
    const encResult = await cofhejs.encrypt([
        Encryptable.uint32(bidValue),
        Encryptable.uint32(depositValue)
    ]);
    if (!encResult.success) throw new Error("加密参数失败");
    const [encryptedBid, encryptedDeposit] = encResult.data;

    // 3. 构建中继签名 (因为合约设计使用 placeBidWithSignature)
    const nonce = await auction.nonces(signer.address);
    // EIP-191 标准签名生成
    const hash = ethers.solidityPackedKeccak256(
        ['address', 'uint256'],
        [auctionAddress, nonce]
    );
    const signature = await signer.signMessage(ethers.getBytes(hash));

    // 4. 发送机密交易
    console.log('正在提交签名和密文到区块链...');
    const tx = await auction.placeBidWithSignature(
        encryptedBid,
        encryptedDeposit,
        nonce,
        signature
    );

    console.log(`交易已发送! Hash: ${tx.hash}`);
    await tx.wait();
    console.log('出价成功处理！');
});

// --------- 任务3：结束拍卖并查看结果 (解密交互) --------- 
task('auction-end', 'End the auction and unseal the final highest price')
  .setAction(async (_, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre;
    const auctionAddress = getDeployment(network.name, 'BlindAuction');
    const [signer] = await ethers.getSigners();

    const Auction = await ethers.getContractFactory('BlindAuction');
    const auction = Auction.attach(auctionAddress) as unknown as BlindAuction;

    // 1. 判断并结束拍卖
    const isEnded = await auction.auctionEnded();
    if (!isEnded) {
        console.log("正在结束拍卖...");
        const txEnd = await auction.endAuction();
        await txEnd.wait();
        console.log("拍卖已结束！");
    } else {
        console.log("拍卖早已结束。");
    }

    // 2. 初始化带访问权限 (Permit) 的通信
    console.log("正在向网络请求查看解密数据的访问权限...");
    const initResult = await cofhejs.initializeWithEthers({
      ethersProvider: signer.provider,
      ethersSigner: signer,
      generatePermit: true, // 重要：这次需要权限，因为你要调用解密
      environment: "TESTNET" 
    });
    if (!initResult.success) throw new Error("CoFHE Permit 初始化失败");

    // 3. 向合约请求密文并进行解密 (仅限 Owner，因为你的合约使用 FHE.allow(highestBid, owner))
    console.log("正在抓取链上结果密文并进行 Unseal...");
    try {
        const [encryptedHighestBid, , encryptedFinalPayment] = await auction.getAuctionResult();
        
        // 核心解密交互：将密文发回网络验证并解密
        const unsealedBid = await cofhejs.unseal(encryptedHighestBid, FheTypes.Uint32);
        const unsealedPayment = await cofhejs.unseal(encryptedFinalPayment, FheTypes.Uint32);
        
        console.log("\n====== 私密解封结果 ======");
        if (unsealedBid.success) {
            console.log(`场上最高出价: ${unsealedBid.data}`);
        }
        if (unsealedPayment.success) {
            console.log(`最终结算价 (次高价/保留价): ${unsealedPayment.data}`);
        }
    } catch(err: any) {
        console.error("解密或拉取失败。你确定你是合约部署者 (Owner) 且拍卖已经结束了吗？", err.message);
    }
});