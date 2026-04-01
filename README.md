# 🛡️ FHE-Vickrey: The Ultimate Zero-Trust Auction Protocol

A commercial-grade, **Fully Confidential** auction protocol built on the **Fhenix (FHE)** network. This project implements the Nobel-prize-winning **Vickrey Auction (Second-Price Sealed-Bid)** mechanism. By leveraging Fully Homomorphic Encryption, we ensure that identities, bid amounts, and financial settlements are 100% encrypted from entry to exit. 🔐

## 🔄 1. The Professional Auction Lifecycle

Our protocol is a "Black Box" for fair trade. Here is the rigorous 4-phase process that ensures security and privacy for all parties:

### 🚪 Phase 1: Entry & Confidential Escrow

- **Anti-Sybil Protection (One Address, One Bid)** 🎯: To prevent market manipulation and "Self-Sniping," each wallet address is restricted to exactly **one bid**. This is enforced at the smart contract level via address mapping.
- **Confidential Escrow (Deposit)** 💰: Every bidder must lock a **Confidential Deposit**. Unlike public auctions where your deposit leaks your budget, our FHE-Escrow keeps your liquidity private.
- **Blind Validation** ✅: The contract performs a "Silent Check" in the background: `Deposit >= Bid` and `Bid >= Public Starting Price`. If a bid is underfunded or below the floor price, it is **cryptographically ignored** without notifying competitors.

### ⏳ Phase 2: The Time-Locked Bidding Window

- **Hard Deadlines** ⏱️: A precise `auctionEndTime` ensures the contract rejects any further incoming ciphers once the clock hits zero.
- **Total Auctioneer Blindness** 🙈: **Even the Owner (Auctioneer) is "blind" during the process.** The contract only grants decryption rights to the bidder and the contract itself (`FHE.allowThis`). The owner cannot see the lead amount, the number of valid bids, or the front-runner's identity.

### ⚙️ Phase 3: Autonomous Calculation & Tie-Breaking

- **Vickrey Mechanism** 📈: The winner is the highest bidder, but the settlement price is set to the **Second-Highest Bid**. This incentivizes "Truthful Bidding."
- **First-Come, First-Served (Tie-Break)** ⚡: Using the `FHE.gt` (Strictly Greater Than) operator, if two users bid the exact same amount, the **earliest timestamped transaction** retains the lead automatically in the encrypted domain.

### 🎁 Phase 4: The Dual-End Autonomous Settlement

Once the auction ends, the contract executes a **Bidirectional Financial Loop** without human intervention:

- **For the Winner (The Acquirer)** 👑:
   - **Asset Transfer**: The `encryptedItemOwner` variable is autonomously updated to the winner's address.
   - **Blind Refund (Change)**: The winner receives a refund of `Your Deposit - Second Highest Price`.

- **For the Loser (The Failed Party) - 100% RECOVERED** 🎈:
   - **Full Refund Guarantee**: The contract calculates `Your Deposit - 0`. **Losers receive 100% of their confidential escrow back.** * **Privacy of Failure**: No one knows how much the losers bid, ensuring no data leaks about their valuation of the asset.

- **For the Seller (The Auctioneer)** 🏦:
   - **Revenue Collection**: The contract precisely calculates the settlement price and moves it to the `ownerTreasury`.

## 🛠️ 2. Technical Implementation: The Engine

### 🧠 Fully Homomorphic Encryption (FHE)

We use the Fhenix `fhEVM` to compute on "ghost data." The blockchain processes the "comparison" and "subtraction" without ever knowing the numbers.

### ⚖️ The "Blind Selector" Logic

Our core "sorting" logic uses nested `FHE.select` and `FHE.and` operators to swap winners and prices based on encrypted booleans (`ebool`) entirely in the encrypted domain.

### 🎭 Identity Obfuscation (Relayer Support)

By supporting **Meta-Transactions**, users sign bids off-chain, and a **Relayer** submits them. On-chain, observers only see the Relayer's address, severing the link between your wallet and your activity.

## 🏆 3. Competitive Advantages

| Feature | Traditional Auction | FHE-Vickrey (Ours) |
| --- | --- | --- |
| **Bid Privacy** | Public / Revealed later | **Always Encrypted** |
| **Winner's Curse** | High (Winners overpay) | **Minimized (Second Price)** |
| **Loser Risk** | Public loss / Data leak | **100% Refund / Total Privacy** |
| **Auctioneer Trust** | Must trust the house | **Zero-Trust (Auctioneer is Blind)** |
| **Front-Running** | Easy (Miner MEV) | **Impossible (Blind)** |

## 💻 4. Getting Started

### 🧪 Run the Commercial Test Suite

Our tests simulate a "War Room" scenario:

1. **The Fraudster**: Tries to bid more than their deposit (Silently Rejected).
2. **The Anonymous Winner**: Sends a winning bid through a relayer (Identity Hidden).
3. **The Fair Loser**: Bids a lower price and receives a **100% Refund** after closing.
4. **The Tie-Breaker**: Two identical bids where the earliest one wins.

```
pnpm install
pnpm test

```

*✨ This project represents the demo of Decentralized Confidential Computing (DeCC). No leaks. No cheats. Just Math.*

## 🚀 5. Deployment Status

This project has been successfully deployed and tested on the Ethereum Sepolia testnet. The deployed contract address is:

**0xbc86EF69d63705d9f3C61569dec4c93e2CB4E1DB**

You can verify the contract and interact with it using the provided Hardhat tasks or directly on the Sepolia Etherscan:

- [View Contract on Sepolia Etherscan](https://sepolia.etherscan.io/address/0xbc86EF69d63705d9f3C61569dec4c93e2CB4E1DB)

This deployment demonstrates the full functionality of the FHE-Vickrey protocol, including encrypted bidding, autonomous settlement, and privacy-preserving refunds.