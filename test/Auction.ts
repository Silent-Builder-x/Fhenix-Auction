import { loadFixture, time } from '@nomicfoundation/hardhat-toolbox/network-helpers'
import hre from 'hardhat'
import { expect } from 'chai'
import { cofhejs, Encryptable, FheTypes } from 'cofhejs/node'

describe('BlindAuction V10.1 (Ultimate Fusion)', function () {
    async function deployAuctionFixture() {
        const [owner, relayer, bidder1, bidder2] = await hre.ethers.getSigners()
        const AuctionFactory = await hre.ethers.getContractFactory('BlindAuction')
        
        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(owner))
        // Reserve price: 200
        const [encryptedReserve] = await hre.cofhe.expectResultSuccess(
            cofhejs.encrypt([Encryptable.uint32(200n)] as const)
        )
        // Deployment: Duration 3600, Starting price 100, Confidential reserve price 200
        const auction = (await (AuctionFactory.connect(owner) as any).deploy(3600, 100, encryptedReserve)) as any

        return { auction, owner, relayer, bidder1, bidder2 }
    }

    it('Should hide identities via relayer, correctly handle tie-breaking, and process blind refunds', async function () {
        const { auction, owner, relayer, bidder1, bidder2 } = await loadFixture(deployAuctionFixture)

        console.log('\n--- V10.1 Ultimate Fusion Test ---')

        // 1. Bidder 1 places a bid of 300 (deposit 300) via relayer
        const nonce1 = await auction.nonces(bidder1.address)
        const messageHash1 = hre.ethers.solidityPackedKeccak256(["address", "uint256"], [await auction.getAddress(), nonce1])
        const signature1 = await bidder1.signMessage(hre.ethers.getBytes(messageHash1))

        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(bidder1))
        const [bid1, dep1] = await hre.cofhe.expectResultSuccess(
            cofhejs.encrypt([Encryptable.uint32(300n), Encryptable.uint32(300n)] as const)
        )
        await auction.connect(relayer).placeBidWithSignature(bid1, dep1, nonce1, signature1)
        console.log('Bidder 1 anonymously placed a bid of 300n.')

        // 2. Bidder 2 places the same bid of 300 (tie-breaking: first bidder wins)
        const nonce2 = await auction.nonces(bidder2.address)
        const messageHash2 = hre.ethers.solidityPackedKeccak256(["address", "uint256"], [await auction.getAddress(), nonce2])
        const signature2 = await bidder2.signMessage(hre.ethers.getBytes(messageHash2))

        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(bidder2))
        const [bid2, dep2] = await hre.cofhe.expectResultSuccess(
            cofhejs.encrypt([Encryptable.uint32(300n), Encryptable.uint32(300n)] as const)
        )
        await auction.connect(relayer).placeBidWithSignature(bid2, dep2, nonce2, signature2)
        console.log('Bidder 2 anonymously placed a bid of 300n (tie).')

        // 3. End the auction
        await time.increase(3601)
        await auction.connect(owner).endAuction()

        // 4. Verify tie-breaking result: Owner decrypts and confirms Bidder 1 wins
        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(owner))
        // Core fix: Call getAuctionResult and retrieve 3 return values
        const [highestHandle, winnerHandle, paymentHandle] = await auction.getAuctionResult()
        
        await hre.cofhe.mocks.expectPlaintext(winnerHandle, BigInt(bidder1.address))
        const unsealedBid = await cofhejs.unseal(highestHandle, FheTypes.Uint32)
        console.log(`\n🎉 Verification successful! Tie-breaking: Bidder 1 wins with the highest bid of ${unsealedBid.data}n`)

        // 5. Verify blind refund: Bidder 2 (loser) should receive a full refund of 300n
        await hre.cofhe.expectResultSuccess(hre.cofhe.initializeWithHardhatSigner(bidder2))
        await auction.connect(bidder2).claimRefund()
        const refundHandle = await auction.connect(bidder2).getMyRefund()
        const unsealedRefund = await cofhejs.unseal(refundHandle, FheTypes.Uint32)
        
        expect(unsealedRefund.data).to.equal(300n)
        console.log(`👤 Loser Bidder 2 successfully refunded: ${unsealedRefund.data}n (full refund)`) 
    })
})