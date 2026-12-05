// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Testnet settlement token with 6 decimals and an open faucet. It has no value.
contract MockUSD is ERC20 {
    uint256 public constant FAUCET_CAP = 10_000 * 1e6;

    constructor() ERC20("Mock USD", "mUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function faucet(address to, uint256 amount) external {
        require(amount <= FAUCET_CAP, "MockUSD: above faucet cap");
        _mint(to, amount);
    }
}
