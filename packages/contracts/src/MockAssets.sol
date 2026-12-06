// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";

/// @notice Testnet ERC-721 asset (an agent skill pack, say). Anyone can mint.
contract MockAsset721 is ERC721 {
    constructor() ERC721("x407 Asset", "X407A") {}

    function mint(address to, uint256 tokenId) external {
        _mint(to, tokenId);
    }
}

/// @notice Testnet ERC-1155 asset (compute credits, datasets). Anyone can mint.
contract MockAsset1155 is ERC1155 {
    constructor() ERC1155("") {}

    function mint(address to, uint256 id, uint256 amount) external {
        _mint(to, id, amount, "");
    }
}

/// @notice Testnet fungible token (a compute-credit coin, say). Anyone can mint.
contract MockAssetToken is ERC20 {
    constructor() ERC20("x407 Token", "X407T") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @notice Testnet project whose ownership can be sold through `OwnershipEscrow` (single-step OpenZeppelin `Ownable`).
contract MockOwnable is Ownable {
    string public name;
    uint256 public counter;

    constructor(address initialOwner, string memory name_) Ownable(initialOwner) {
        name = name_;
    }

    /// @dev Something only the owner can do, so a test can tell who controls the project.
    function bump() external onlyOwner {
        ++counter;
    }
}
