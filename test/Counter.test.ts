import { loadFixture, time } from '@nomicfoundation/hardhat-toolbox/network-helpers'
import hre from 'hardhat'
import { expect } from 'chai'
import { cofhejs, Encryptable, FheTypes } from 'cofhejs/node'

describe('BlindAuction V10.1 (Ultimate Fusion)', function () {
    async function deployAuctionFixture() {
        const [owner, relayer, bidder1, bidder2] = await hre.ethers.getSigners()
        const AuctionFactory = await hre.ethers.getContractFactory('BlindAuction')
        
        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(owner))
        // 底价 200
        const [encryptedReserve] = await hre.cofhe.expectResultSuccess(
            cofhejs.encrypt([Encryptable.uint32(200n)] as const)
        )
        // 部署：时间 3600, 起拍价 100, 机密底价 200
        const auction = (await (AuctionFactory.connect(owner) as any).deploy(3600, 100, encryptedReserve)) as any

        return { auction, owner, relayer, bidder1, bidder2 }
    }

    it('应通过中继器隐藏身份，并正确执行先到先得的平局逻辑与盲退款', async function () {
        const { auction, owner, relayer, bidder1, bidder2 } = await loadFixture(deployAuctionFixture)

        console.log('\n--- V10.1 终极合体测试 ---')

        // 1. Bidder 1 通过中继器投标 300 (押金 300)
        const nonce1 = await auction.nonces(bidder1.address)
        const messageHash1 = hre.ethers.solidityPackedKeccak256(["address", "uint256"], [await auction.getAddress(), nonce1])
        const signature1 = await bidder1.signMessage(hre.ethers.getBytes(messageHash1))

        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(bidder1))
        const [bid1, dep1] = await hre.cofhe.expectResultSuccess(
            cofhejs.encrypt([Encryptable.uint32(300n), Encryptable.uint32(300n)] as const)
        )
        await auction.connect(relayer).placeBidWithSignature(bid1, dep1, nonce1, signature1)
        console.log('Bidder 1 匿名出价 300n。')

        // 2. Bidder 2 通过中继器同样出价 300 (触发平局，应判定先到者获胜)
        const nonce2 = await auction.nonces(bidder2.address)
        const messageHash2 = hre.ethers.solidityPackedKeccak256(["address", "uint256"], [await auction.getAddress(), nonce2])
        const signature2 = await bidder2.signMessage(hre.ethers.getBytes(messageHash2))

        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(bidder2))
        const [bid2, dep2] = await hre.cofhe.expectResultSuccess(
            cofhejs.encrypt([Encryptable.uint32(300n), Encryptable.uint32(300n)] as const)
        )
        await auction.connect(relayer).placeBidWithSignature(bid2, dep2, nonce2, signature2)
        console.log('Bidder 2 匿名出价 300n (平局)。')

        // 3. 结束拍卖
        await time.increase(3601)
        await auction.connect(owner).endAuction()

        // 4. 验证平局结果：Owner 解密确认 Bidder 1 获胜
        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(owner))
        // 核心修复：调用 getAuctionResult 并获取 3 个返回值
        const [highestHandle, winnerHandle, paymentHandle] = await auction.getAuctionResult()
        
        await hre.cofhe.mocks.expectPlaintext(winnerHandle, BigInt(bidder1.address))
        const unsealedBid = await cofhejs.unseal(highestHandle, FheTypes.Uint32)
        console.log(`\n🎉 验证成功！平局先到先得：赢家为 Bidder 1，最高价为 ${unsealedBid.data}n`)

        // 5. 验证盲退款：Bidder 2 (输家) 应退回全额 300n
        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(bidder2))
        await auction.connect(bidder2).claimRefund()
        const refundHandle = await auction.connect(bidder2).getMyRefund()
        const unsealedRefund = await cofhejs.unseal(refundHandle, FheTypes.Uint32)
        
        expect(unsealedRefund.data).to.equal(300n)
        console.log(`👤 输家 Bidder 2 退款成功：${unsealedRefund.data}n (全额退回)`)
    })
})