// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

import "@fhenixprotocol/cofhe-contracts/FHE.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/**
 * @title BlindAuction V10.1 (The Ultimate Fusion)
 * @dev The ultimate full-featured version: Relayer-supported private bidding, blind financial settlement, blind refunds, private result queries, and first-come-first-served tie-breaking.
 */
contract BlindAuction {
    using ECDSA for bytes32;

    // --- Public States ---
    uint256 public auctionEndTime;
    bool public auctionEnded;
    uint32 public startingPrice;
    address public owner;

    mapping(address => bool) public hasBidded;
    mapping(address => uint256) public nonces;
    mapping(address => bool) public hasClaimedRefund;
    mapping(address => bool) public resultCalculated;

    // --- Confidential States: Auction Core ---
    euint32 private highestBid;
    euint32 private secondHighestBid;
    eaddress private encryptedHighestBidder;
    euint32 private reservePrice; 
    euint32 private encryptedStartingPrice;

    // --- Confidential States: Financials and Ownership ---
    eaddress private encryptedItemOwner; 
    euint32 private finalPaymentAmount;
    euint32 private ownerTreasury; 
    ebool private isSold;          

    // --- Confidential States: User Ledger and Private Results ---
    mapping(address => euint32) private encryptedDeposits; 
    mapping(address => ebool) private userIsWinner;       
    mapping(address => euint32) private userPayment;      

    event AuctionEnded();

    constructor(uint256 _biddingTime, uint32 _startingPrice, InEuint32 memory _encryptedReservePrice) {
        owner = msg.sender;
        auctionEndTime = block.timestamp + _biddingTime;
        startingPrice = _startingPrice;
        
        highestBid = FHE.asEuint32(0);
        secondHighestBid = FHE.asEuint32(0);
        encryptedHighestBidder = FHE.asEaddress(address(0));
        reservePrice = FHE.asEuint32(_encryptedReservePrice);
        encryptedStartingPrice = FHE.asEuint32(_startingPrice);
        encryptedItemOwner = FHE.asEaddress(msg.sender);
        ownerTreasury = FHE.asEuint32(0);
        
        FHE.allowThis(highestBid);
        FHE.allowThis(secondHighestBid);
        FHE.allowThis(encryptedHighestBidder);
        FHE.allowThis(reservePrice);
        FHE.allowThis(encryptedStartingPrice);
        FHE.allowThis(encryptedItemOwner);
        FHE.allowThis(ownerTreasury);
    }

    /**
     * @dev Supports relayer-based private bidding.
     */
    function placeBidWithSignature(
        InEuint32 calldata bidValue,
        InEuint32 calldata depositValue,
        uint256 nonce,
        bytes calldata signature
    ) public {
        require(block.timestamp <= auctionEndTime, "Auction ended");

        bytes32 hash = MessageHashUtils.toEthSignedMessageHash(
            keccak256(abi.encodePacked(address(this), nonce))
        );
        address bidder = hash.recover(signature);
        
        require(!hasBidded[bidder], "Already bidded");
        require(nonce == nonces[bidder], "Invalid nonce");
        
        hasBidded[bidder] = true;
        nonces[bidder]++;

        eaddress encryptedBidder = FHE.asEaddress(bidder);
        euint32 newBid = FHE.asEuint32(bidValue);
        euint32 newDeposit = FHE.asEuint32(depositValue);

        encryptedDeposits[bidder] = newDeposit;
        FHE.allowThis(newDeposit);

        ebool isFunded = FHE.gte(newDeposit, newBid);
        ebool isAboveStart = FHE.gte(newBid, encryptedStartingPrice);
        ebool isEligible = FHE.and(isFunded, isAboveStart);

        ebool isHighest = FHE.and(isEligible, FHE.gt(newBid, highestBid));
        ebool isHigherThanSecond = FHE.and(isEligible, FHE.gt(newBid, secondHighestBid));

        euint32 potentialSecond = FHE.select(isHigherThanSecond, newBid, secondHighestBid);
        secondHighestBid = FHE.select(isHighest, highestBid, potentialSecond);
        highestBid = FHE.select(isHighest, newBid, highestBid);
        encryptedHighestBidder = FHE.select(isHighest, encryptedBidder, encryptedHighestBidder);

        FHE.allowThis(highestBid);
        FHE.allowThis(secondHighestBid);
        FHE.allowThis(encryptedHighestBidder);
    }

    function endAuction() public {
        require(block.timestamp > auctionEndTime, "Not ended");
        require(!auctionEnded, "Already ended");
        auctionEnded = true;

        isSold = FHE.gte(highestBid, reservePrice);
        encryptedItemOwner = FHE.select(isSold, encryptedHighestBidder, encryptedItemOwner);

        ebool secondGtReserve = FHE.gt(secondHighestBid, reservePrice);
        finalPaymentAmount = FHE.select(secondGtReserve, secondHighestBid, reservePrice);
        finalPaymentAmount = FHE.select(isSold, finalPaymentAmount, FHE.asEuint32(0));

        ownerTreasury = finalPaymentAmount;

        FHE.allowThis(encryptedItemOwner);
        FHE.allowThis(finalPaymentAmount);
        FHE.allowThis(ownerTreasury);
        
        // Allow the Owner to view the final highest bid and treasury.
        FHE.allow(highestBid, owner);
        FHE.allow(ownerTreasury, owner);

        emit AuctionEnded();
    }

    /**
     * @dev Fixed result retrieval interface: named getAuctionResult.
     */
    function getAuctionResult() public view returns (euint32, eaddress, euint32) {
        require(auctionEnded, "Not ended");
        return (highestBid, encryptedHighestBidder, finalPaymentAmount);
    }

    function calculateMyResult() public {
        require(auctionEnded, "Not ended");
        eaddress caller = FHE.asEaddress(msg.sender);
        ebool amIWinner = FHE.eq(caller, encryptedItemOwner);
        euint32 myCost = FHE.select(amIWinner, finalPaymentAmount, FHE.asEuint32(0));

        FHE.allowSender(amIWinner);
        FHE.allowSender(myCost);

        userIsWinner[msg.sender] = amIWinner;
        userPayment[msg.sender] = myCost;
        resultCalculated[msg.sender] = true;
    }

    function getMyResult() public view returns (ebool, euint32) {
        require(resultCalculated[msg.sender], "Not calculated");
        return (userIsWinner[msg.sender], userPayment[msg.sender]);
    }

    function claimRefund() public {
        require(auctionEnded, "Not ended");
        require(hasBidded[msg.sender], "No bid");
        require(!hasClaimedRefund[msg.sender], "Claimed");
        
        hasClaimedRefund[msg.sender] = true;
        eaddress caller = FHE.asEaddress(msg.sender);
        ebool amIWinner = FHE.eq(caller, encryptedItemOwner);
        euint32 deduct = FHE.select(amIWinner, finalPaymentAmount, FHE.asEuint32(0));
        
        euint32 myRefund = FHE.sub(encryptedDeposits[msg.sender], deduct);
        FHE.allowSender(myRefund);
        encryptedDeposits[msg.sender] = myRefund;
    }

    function getMyRefund() public view returns (euint32) {
        return encryptedDeposits[msg.sender];
    }
}