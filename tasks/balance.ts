import { task } from "hardhat/config";

task("balance", "查询当前账户余额")
  .setAction(async (_, hre) => {
    const { ethers } = hre;
    const [signer] = await ethers.getSigners();
    const balance = await ethers.provider.getBalance(signer.address);
    console.log("------------------------------------------");
    console.log("地址:", signer.address);
    console.log("网络:", hre.network.name);
    console.log("余额:", ethers.formatEther(balance), "ETH");
    console.log("------------------------------------------");
  });